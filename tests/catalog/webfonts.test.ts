import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FontMemory, WebFonts } from "../../src/catalog";
import { type FaceSpec, FontCache } from "../../src/catalog/cache";
import { FakeCacheStorage, FakeFace, fakePage } from "./fixtures";

const LATIN = "https://fonts.test/lato-latin.woff2";
const CYRILLIC = "https://fonts.test/lato-cyrillic.woff2";

const FACES: FaceSpec[] = [
  { url: LATIN, descriptors: { unicodeRange: "U+0000-00FF" }, eager: true },
  { url: CYRILLIC, descriptors: { unicodeRange: "U+0400-045F" }, eager: false },
];

/** Let the promise chains behind a load run out. */
const settle = (): Promise<void> => new Promise((done) => setTimeout(done));

describe("WebFonts", () => {
  let page: Set<FakeFace>;
  let requests: string[];

  beforeEach(() => {
    page = fakePage();
    requests = [];

    vi.stubGlobal("fetch", async (url: string) => {
      requests.push(url);

      return new Response(new ArrayBuffer(100));
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  /** A loader over a fresh cache, with `Lato` as its one family. */
  async function openWeb(storage = new FakeCacheStorage()) {
    const memory = new FontMemory();
    const cache = new FontCache(storage);
    const web = new WebFonts(cache, memory);

    let manifests = 0;
    const load = (): Promise<void> =>
      web.load("google:lato", async () => (manifests++, FACES));

    return { web, memory, cache, load, manifests: () => manifests };
  }

  it("registers stored files from their bytes, the rest by URL", async () => {
    const { web, memory, load } = await openWeb();

    expect(web.has("google:lato")).toBe(false);
    await load();

    const faces = [...page].map(({ family, source, status }) => ({
      family,
      source: typeof source === "string" ? source : source.byteLength,
      status,
    }));

    expect(faces).toHaveLength(2);
    expect(faces).toContainEqual({
      family: "fontex-google-lato",
      source: 100,
      status: "loaded",
    });
    expect(faces).toContainEqual({
      family: "fontex-google-lato",
      source: `url("${CYRILLIC}")`,
      status: "unloaded",
    });

    expect(requests).toEqual([LATIN]);
    expect(web.has("google:lato")).toBe(true);
    expect(memory.families.size).toBe(100);
  });

  it("loads a family once, however often it is asked", async () => {
    const { load, manifests } = await openWeb();

    await Promise.all([load(), load()]);
    await load();

    expect(manifests()).toBe(1);
    expect(page.size).toBe(2);
  });

  it("takes a released family off the page, and loads it anew", async () => {
    const { memory, load, manifests } = await openWeb();

    await load();
    memory.release();

    expect(page.size).toBe(0);

    await load();

    // From the cache this time: no manifest, no network
    expect(page.size).toBe(2);
    expect(manifests()).toBe(1);
    expect(requests).toEqual([LATIN]);
  });

  it("stores a waiting face once a text made the browser fetch it", async () => {
    const storage = new FakeCacheStorage();
    const { memory, cache, load } = await openWeb(storage);

    await load();

    const cyrillic = [...page].find((face) => face.status === "unloaded")!;
    cyrillic.use();
    await settle();

    expect(requests).toEqual([LATIN, CYRILLIC]);
    expect(cache.usage().rest.bytes).toBe(200);
    expect(memory.families.size).toBe(200);
    expect(storage.files.size).toBe(2);
  });

  it("leaves nothing on the page when a face is rejected", async () => {
    const { memory, load } = await openWeb();

    // The browser refuses the font file
    vi.stubGlobal(
      "FontFace",
      class extends FakeFace {
        override async load(): Promise<never> {
          throw new DOMException("Invalid font", "SyntaxError");
        }
      },
    );

    await expect(load()).rejects.toThrow("The browser rejected this font");

    expect(page.size).toBe(0);
    expect(memory.families.count).toBe(0);
  });
});
