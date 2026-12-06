/**
 * Shared test fixtures: family records, a scriptable source, and fakes
 * of the page's font set and of the font cache's storage.
 */

import { vi } from "vitest";

import type {
  CachedFamily,
  Family,
  FontCacheStorage,
  FontSource,
  LoadedFont,
} from "../../src/catalog";
import { knobAxes } from "../../src/catalog";
import { familyId, slugify } from "../../src/catalog/names";

/** Build a family record; `source` and `name` make the id. */
export function family(
  source: string,
  name: string,
  more: Partial<Family> = {},
): Family {
  return {
    id: familyId(source, slugify(name)),
    source,
    name,
    axes: [],
    weights: [400],
    italics: [],
    ...more,
  };
}

/** A source that lists what it is told and counts its loads. */
export class FakeSource implements FontSource {
  readonly label = "Fake";
  loads = 0;

  private listener = (): void => {};

  constructor(
    readonly id: string,
    public families: Family[],
  ) {}

  async status(): Promise<"ready"> {
    return "ready";
  }

  async list(): Promise<Family[]> {
    return this.families;
  }

  async load(found: Family): Promise<LoadedFont> {
    this.loads++;

    return {
      id: found.id,
      label: found.name,
      family: `css-${found.id}`,
      axes: knobAxes(found),
    };
  }

  preview(found: Family): string {
    return `preview-${found.id}`;
  }

  subscribe(listener: () => void): () => void {
    this.listener = listener;

    return () => {};
  }

  /** Replace the listing and tell the catalog. */
  relist(families: Family[]): void {
    this.families = families;
    this.listener();
  }
}

// ---------------------------------------------------------------------
// The page's fonts
// ---------------------------------------------------------------------

/** Stands in for `FontFace`: loads when told to, never by itself. */
export class FakeFace {
  status = "unloaded";

  /** Resolves once the face is loaded, as on the real thing. */
  readonly loaded: Promise<FakeFace>;

  /** What the browser does when a text needs the face. */
  use: () => void = () => {};

  constructor(
    readonly family: string,
    readonly source: string | ArrayBuffer,
    readonly descriptors: FontFaceDescriptors = {},
  ) {
    this.loaded = new Promise((resolve) => {
      this.use = () => {
        this.status = "loaded";
        resolve(this);
      };
    });
  }

  async load(): Promise<FakeFace> {
    this.use();

    return this;
  }
}

/**
 * Stub `FontFace` and `document.fonts`. Undo it with
 * `vi.unstubAllGlobals()`.
 *
 * @returns The faces registered with the page, live.
 */
export function fakePage(): Set<FakeFace> {
  const faces = new Set<FakeFace>();

  vi.stubGlobal("FontFace", FakeFace);
  vi.stubGlobal("document", {
    fonts: {
      add: (face: FakeFace) => faces.add(face),
      delete: (face: FakeFace) => faces.delete(face),
    },
  });

  return faces;
}

// ---------------------------------------------------------------------
// Font cache storage
// ---------------------------------------------------------------------

/** In-memory font cache storage; survives the cache built over it. */
export class FakeCacheStorage implements FontCacheStorage {
  readonly families = new Map<string, CachedFamily>();

  /** `<family id> <URL>` → bytes. */
  readonly files = new Map<string, ArrayBuffer>();

  /** Fail every call, like a blocked or full storage. */
  broken = false;

  async list(): Promise<CachedFamily[]> {
    this.check();

    return [...this.families.values()].map((family) => structuredClone(family));
  }

  async write(
    family: CachedFamily,
    files: ReadonlyMap<string, ArrayBuffer> = new Map(),
  ): Promise<void> {
    this.check();

    this.families.set(family.id, structuredClone(family));
    for (const [url, bytes] of files)
      this.files.set(`${family.id} ${url}`, bytes);
  }

  async read(id: string, url: string): Promise<ArrayBuffer | undefined> {
    this.check();

    return this.files.get(`${id} ${url}`);
  }

  async remove(ids: readonly string[]): Promise<void> {
    this.check();

    for (const id of ids) {
      this.families.delete(id);

      for (const key of this.files.keys()) {
        if (key.startsWith(`${id} `)) this.files.delete(key);
      }
    }
  }

  private check(): void {
    if (this.broken) throw new Error("Storage is blocked");
  }
}
