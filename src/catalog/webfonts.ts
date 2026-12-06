/**
 * Web font loading, shared by the sources whose families are files on
 * the web: through the font cache, onto the page, into font memory.
 */

import { type FaceSpec, FontCache } from "./cache";
import { addFace, lazyFace, removeFaces } from "./faces";
import { FontMemory } from "./memory";
import { cssFamily } from "./names";
import { Once } from "./once";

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
      .then((size) => this.memory.families.grow(id, size))
      .catch(() => {
        // Offline or blocked: the text shows in a fallback font
      });

    return face;
  }
}
