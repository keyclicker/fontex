/**
 * Web font loading, shared by the sources whose families are files on
 * the web: through the font cache, onto the page, into font memory.
 */

import { type CachedFile, type FaceSpec, FontCache } from "./cache";
import { addFace, lazyFace, removeFaces } from "./faces";
import { filesOf, readFace } from "./info";
import { FontMemory } from "./memory";
import { cssFamily } from "./names";
import { Once } from "./once";
import type { FaceInfo, FaceStyle, PreviewFont } from "./types";

/**
 * Loads whole families from their font files.
 *
 * A loaded family is stored in the font cache, so it needs no network
 * next time, and registered with font memory, which releases it when
 * it hasn't been needed for a while.
 */
export class WebFonts {
  private readonly loads = new Once<void>();

  /**
   * @param cache - Stores nothing by default.
   * @param memory - The catalog's one {@link FontMemory}.
   */
  constructor(
    private readonly cache: FontCache = new FontCache(),
    readonly memory: FontMemory = new FontMemory(),
  ) {}

  /**
   * Whether a whole family is at hand, loaded or stored: it then needs
   * no network, and a list row may as well draw with it.
   */
  has(id: string): boolean {
    return this.memory.families.has(id) || this.cache.has(id);
  }

  /**
   * What a list row of a family at hand draws with: the whole family
   * once it is on the page. Until then the row keeps the preview it
   * has, if that covers it, so the hand-over shows nothing; without
   * one it waits for the whole family.
   *
   * @param load - Loads the family; called when `fetch` is set.
   * @param preview - The row's preview, if one covers it already.
   * @returns `undefined` for a family not at hand: the source draws
   *   the row its own way.
   */
  row(
    id: string,
    fetch: boolean,
    load: () => Promise<unknown>,
    preview?: PreviewFont,
  ): PreviewFont | undefined {
    if (!this.has(id)) return undefined;

    if (fetch) load().catch(() => {});

    if (this.memory.families.has(id)) {
      return { family: cssFamily(id), state: "ready" };
    }

    return preview ?? { family: cssFamily(id), state: "loading" };
  }

  /**
   * Put a family on the page, under {@link cssFamily} of its id. Safe
   * to repeat: a loaded family registers its faces once.
   *
   * @param manifest - Lists the family's faces; only asked when the
   *   family isn't stored.
   * @throws If a file can't be fetched or the browser rejects it.
   */
  load(id: string, manifest: () => Promise<FaceSpec[]>): Promise<void> {
    this.memory.families.touch(id);

    return this.loads.run(id, () => this.register(id, manifest));
  }

  /**
   * Describe one face of a family from its files.
   *
   * The stored files are read as they are: for a family that is
   * loaded, nothing is downloaded. A file for a script no text has
   * needed isn't stored, and is left out unless `whole` is set; then
   * it is fetched and stored, as when a text asks for it.
   *
   * @param manifest - As for {@link WebFonts.load}.
   * @throws If the face has no file, or one can't be had or read.
   */
  async info(
    id: string,
    manifest: () => Promise<FaceSpec[]>,
    style: FaceStyle,
    whole: boolean,
  ): Promise<FaceInfo> {
    const files = filesOf(await this.cache.load(id, manifest), style);
    if (files.length === 0) throw new Error("The family has no such face");

    // With nothing at hand, one file still has to speak for the face
    const wanted = files.filter(
      ({ bytes }, i) => whole || bytes || (i === 0 && !files.some(stored)),
    );

    const read = await Promise.all(
      wanted.map(({ url, bytes }) => bytes ?? this.cache.add(id, url)),
    );

    return readFace(read, files.length - read.length);
  }

  private async register(
    id: string,
    manifest: () => Promise<FaceSpec[]>,
  ): Promise<void> {
    const name = cssFamily(id);
    const files = await this.cache.load(id, manifest);

    const added = await Promise.allSettled(
      files.map(async ({ url, descriptors, bytes }) =>
        bytes
          ? addFace(name, bytes, descriptors)
          : this.waiting(id, name, url, descriptors),
      ),
    );

    const faces = added.flatMap((result) =>
      result.status === "fulfilled" ? [result.value] : [],
    );
    const failure = added.find((result) => result.status === "rejected");

    // All or nothing: half a family would render with holes
    if (failure) {
      removeFaces(faces);
      throw failure.reason;
    }

    const size = files.reduce(
      (sum, { bytes }) => sum + (bytes?.byteLength ?? 0),
      0,
    );

    this.memory.families.put(id, size, () => {
      removeFaces(faces);
      this.loads.forget(id);
    });
  }

  /**
   * Register a face whose file isn't stored. Once a text makes the
   * browser fetch it, it is stored too: the cache learns the scripts
   * the user actually sets.
   */
  private waiting(
    id: string,
    name: string,
    url: string,
    descriptors: FontFaceDescriptors,
  ): FontFace {
    const face = lazyFace(name, url, descriptors);

    face.loaded
      .then(() => this.cache.add(id, url))
      .then((bytes) => this.memory.families.grow(id, bytes.byteLength))
      .catch(() => {
        // Offline or blocked: the text says so, see `pageState`
      });

    return face;
  }
}

/** Whether a file's bytes are at hand. */
function stored(file: CachedFile): boolean {
  return !!file.bytes;
}
