/**
 * The font cache: font files kept between sessions, so a family that
 * was opened once loads without the network.
 *
 * Only whole families land here, when a source loads one; a list
 * preview never does. Families the user holds on to stay for good. The
 * rest share a size budget and go least recently used first.
 *
 * Storage sits behind {@link FontCacheStorage}: IndexedDB in the
 * browser now, a folder on disk in the desktop app later.
 */

import { Emitter } from "./emitter";
import { evictions } from "./eviction";

const MB = 1024 * 1024;

/** Room for the stored families nobody keeps: a few hundred of them. */
export const CACHE_BUDGET = 100 * MB;

// ---------------------------------------------------------------------
// Model
// ---------------------------------------------------------------------

/** One font file of a family, as its source declares it. */
export interface FaceSpec {
  /** Where the file is. Also its name in the cache. */
  url: string;
  descriptors: FontFaceDescriptors;

  /**
   * Fetch it with the family. A face that isn't eager waits for a
   * text that needs it, like a script the sample may never use.
   */
  eager: boolean;
}

/** A face of a stored family. */
export interface CachedFace {
  url: string;
  descriptors: FontFaceDescriptors;

  /** Bytes of its stored file; absent while the file isn't stored. */
  size?: number;
}

/** The record of a stored family; its files are stored beside it. */
export interface CachedFamily {
  /** The {@link Family.id}. */
  id: string;

  /** Every face its source declared, stored or not. */
  faces: CachedFace[];

  /** When it was last loaded, in ms since the epoch. */
  used: number;
}

/** A face on its way to the page. */
export interface CachedFile {
  url: string;
  descriptors: FontFaceDescriptors;

  /** The file; absent when it isn't stored, and the URL has to do. */
  bytes?: ArrayBuffer;
}

/** Where the cache lives. */
export interface FontCacheStorage {
  /** The record of every stored family. */
  list(): Promise<CachedFamily[]>;

  /**
   * Write a family's record, and the files that come with it. Files
   * it has already stay.
   *
   * @param files - URL → bytes.
   */
  write(
    family: CachedFamily,
    files?: ReadonlyMap<string, ArrayBuffer>,
  ): Promise<void>;

  /** One stored file; `undefined` when it isn't there. */
  read(id: string, url: string): Promise<ArrayBuffer | undefined>;

  /** Drop families: their records and every file. */
  remove(ids: readonly string[]): Promise<void>;
}

/** A number of stored families and what they weigh. */
export interface CacheTally {
  families: number;
  bytes: number;
}

/** What the cache holds. */
export interface CacheUsage {
  /** Families the user holds on to: never evicted. */
  kept: CacheTally;

  /** The rest: evicted beyond `budget`. */
  rest: CacheTally;

  /** Bytes the rest may take. */
  budget: number;
}

export interface FontCacheOptions {
  /** Bytes for the families nobody keeps; {@link CACHE_BUDGET}. */
  budget?: number;

  /** Ids of the families that are never evicted. */
  kept?: () => ReadonlySet<string>;

  /** Whether a family is in use: it isn't evicted while it is. */
  held?: (id: string) => boolean;

  /** For tests. */
  fetch?: typeof fetch;
  now?: () => number;
}

// ---------------------------------------------------------------------
// Cache
// ---------------------------------------------------------------------

/**
 * Font files, kept between sessions.
 *
 * Never fails on its storage: without one, or with one that is full or
 * blocked, families simply come from the network every time.
 *
 * @example
 * const cache = new FontCache(new IdbFontCacheStorage(), {
 *   kept: () => userData.kept(),
 * });
 *
 * // The first call fetches and stores, later ones read the storage
 * const files = await cache.load("google:lato", async () => faces);
 */
export class FontCache {
  /**
   * Settles once the storage has said what it holds. Until then the
   * cache looks empty; whatever reads or writes it waits by itself.
   */
  readonly ready: Promise<void>;

  /** Family id → its record, for every stored family. */
  private readonly index = new Map<string, CachedFamily>();
  private readonly changes = new Emitter();

  private readonly budget: number;
  private readonly kept: () => ReadonlySet<string>;
  private readonly held: (id: string) => boolean;

  private readonly fetch: typeof fetch;
  private readonly now: () => number;

  /**
   * Starts reading the storage; see {@link FontCache.ready}.
   *
   * @param storage - Leave out to store nothing.
   */
  constructor(
    private readonly storage?: FontCacheStorage,
    options: FontCacheOptions = {},
  ) {
    this.budget = options.budget ?? CACHE_BUDGET;
    this.kept = options.kept ?? (() => new Set());
    this.held = options.held ?? (() => false);

    this.fetch = options.fetch ?? ((...request) => fetch(...request));
    this.now = options.now ?? Date.now;

    this.ready = this.restore();
  }

  /**
   * Hear about families stored and dropped.
   *
   * @returns A function that removes the listener again.
   */
  subscribe(listener: () => void): () => void {
    return this.changes.subscribe(listener);
  }

  /** Whether a family is stored: it then loads without the network. */
  has(id: string): boolean {
    return this.index.has(id);
  }

  usage(): CacheUsage {
    const kept = this.kept();
    const usage: CacheUsage = {
      kept: { families: 0, bytes: 0 },
      rest: { families: 0, bytes: 0 },
      budget: this.budget,
    };

    for (const family of this.index.values()) {
      const tally = kept.has(family.id) ? usage.kept : usage.rest;

      tally.families++;
      tally.bytes += sizeOf(family);
    }

    return usage;
  }

  /**
   * The files of a family: from the storage, or fetched and stored on
   * the way.
   *
   * @param manifest - Lists the family's faces. Only asked when the
   *   family isn't stored; it may use the network.
   * @throws If the family isn't stored and can't be fetched.
   */
  async load(
    id: string,
    manifest: () => Promise<FaceSpec[]>,
  ): Promise<CachedFile[]> {
    await this.ready;

    const stored = this.index.get(id);
    const files = stored && (await this.read(stored));

    if (stored && files) {
      stored.used = this.now();
      void this.write(stored);

      return files;
    }

    const fetched = await Promise.all(
      (await manifest()).map(async ({ url, descriptors, eager }) => ({
        url,
        descriptors,
        bytes: eager ? await this.download(url) : undefined,
      })),
    );

    await this.store(id, fetched);

    return fetched;
  }

  /**
   * Store one more file of a stored family: a face the page ended up
   * needing after all.
   *
   * @returns The file's size in bytes.
   * @throws If the file can't be fetched.
   */
  async add(id: string, url: string): Promise<number> {
    const bytes = await this.download(url);

    // The family may have been dropped while the file came in
    const family = this.index.get(id);
    const face = family?.faces.find((candidate) => candidate.url === url);

    if (family && face) {
      face.size = bytes.byteLength;

      await this.write(family, new Map([[url, bytes]]));
      this.changes.emit();

      await this.trim();
    }

    return bytes.byteLength;
  }

  /** Evict what is over budget, least recently used first. */
  async trim(): Promise<void> {
    await this.ready;

    const kept = this.kept();

    const rest = [...this.index.values()]
      .filter((family) => !kept.has(family.id))
      .map((family) => ({
        key: family.id,
        size: sizeOf(family),
        used: family.used,
        held: this.held(family.id),
      }));

    await this.drop(evictions(rest, this.budget));
  }

  /**
   * Drop stored families.
   *
   * @param all - The kept ones too; otherwise only the rest.
   */
  async clear(all = false): Promise<void> {
    await this.ready;

    const kept = this.kept();

    await this.drop(
      [...this.index.keys()].filter((id) => all || !kept.has(id)),
    );
  }

  // --- Internals -----------------------------------------------------

  /** Take the index from the storage. Never fails. */
  private async restore(): Promise<void> {
    try {
      for (const family of (await this.storage?.list()) ?? []) {
        this.index.set(family.id, family);
      }
    } catch {
      // Unreadable: start empty
    }

    if (this.index.size > 0) this.changes.emit();
  }

  /** Read a family's files; `undefined` when a stored one is missing. */
  private async read(family: CachedFamily): Promise<CachedFile[] | undefined> {
    try {
      return await Promise.all(
        family.faces.map(async ({ url, descriptors, size }) => {
          if (size === undefined) return { url, descriptors };

          const bytes = await this.storage!.read(family.id, url);
          if (!bytes) throw new Error(`Not stored: ${url}`);

          return { url, descriptors, bytes };
        }),
      );
    } catch {
      return undefined;
    }
  }

  /** Put a freshly fetched family into the storage, and make room. */
  private async store(id: string, files: CachedFile[]): Promise<void> {
    const family: CachedFamily = {
      id,
      used: this.now(),
      faces: files.map(({ url, descriptors, bytes }) => ({
        url,
        descriptors,
        size: bytes?.byteLength,
      })),
    };

    const stored = files.flatMap(({ url, bytes }) =>
      bytes ? [[url, bytes] as const] : [],
    );

    if (!(await this.write(family, new Map(stored)))) return;

    this.index.set(id, family);
    this.changes.emit();

    await this.trim();
  }

  /** @returns Whether the storage took it. */
  private async write(
    family: CachedFamily,
    files?: ReadonlyMap<string, ArrayBuffer>,
  ): Promise<boolean> {
    if (!this.storage) return false;

    try {
      await this.storage.write(family, files);

      return true;
    } catch {
      // Storage is full, blocked or missing: the session still works
      return false;
    }
  }

  private async drop(ids: string[]): Promise<void> {
    if (ids.length === 0) return;

    for (const id of ids) this.index.delete(id);
    this.changes.emit();

    try {
      await this.storage?.remove(ids);
    } catch {
      // Still stored, so listed again next session: a trim drops them
    }
  }

  /** @throws If the file can't be fetched. */
  private async download(url: string): Promise<ArrayBuffer> {
    const response = await this.fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}: ${url}`);

    return response.arrayBuffer();
  }
}

/** Bytes of a family's stored files. */
function sizeOf(family: CachedFamily): number {
  return family.faces.reduce((sum, face) => sum + (face.size ?? 0), 0);
}
