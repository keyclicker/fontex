import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FontMemory, GoogleSource, WebFonts } from "../../src/catalog";
import { FontCache } from "../../src/catalog/cache";
import { FakeCacheStorage, type FakeFace, fakePage, family } from "./fixtures";

/** Let queued microtasks and the fake fetches run. */
const settle = (): Promise<void> => new Promise((done) => setTimeout(done));

/** Whether a request is for a font file, not a stylesheet. */
const isFile = (url: string): boolean => url.startsWith(FILES);
const FILES = "https://fonts.test/";

describe("GoogleSource.preview", () => {
  /** The stylesheets asked for. */
  let requests: URL[];
  let page: Set<FakeFace>;
  let online: boolean;

  beforeEach(() => {
    requests = [];
    online = true;
    page = fakePage();

    // Answer like the CSS API: one rule per family asked for
    vi.stubGlobal("fetch", async (url: string) => {
      if (isFile(url)) return new Response(new ArrayBuffer(8));

      requests.push(new URL(url));
      if (!online) throw new TypeError("Failed to fetch");

      const rules = new URL(url).searchParams.getAll("family").map((spec) => {
        const name = spec.split(":")[0];

        return (
          `@font-face { font-family: '${name}'; ` +
          `src: url(${FILES}${name}.woff2); }`
        );
      });

      return new Response(rules.join("\n"));
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const NO_SNAPSHOT = async () => ({ synced: "", subsets: [], families: [] });

  const source = (): GoogleSource => new GoogleSource(NO_SNAPSHOT);

  /** Names of the CSS families on the page. */
  const shown = (): string[] => [...page].map((face) => face.family);

  it("names the preview family at once, loading", () => {
    expect(source().preview(family("google", "Lato"))).toEqual({
      family: "fontex-google-lato-preview",
      state: "loading",
    });
  });

  it("only names the family when told not to fetch", async () => {
    const google = source();
    const lato = family("google", "Lato");

    expect(google.preview(lato, "Lato", false).family).toBe(
      "fontex-google-lato-preview",
    );
    await settle();

    expect(requests).toHaveLength(0);
  });

  it("is ready once its stylesheet came in", async () => {
    const google = source();
    const lato = family("google", "Lato");

    google.preview(lato);
    await settle();

    expect(google.preview(lato).state).toBe("ready");
  });

  it("keeps characters on their way loading, never missing", async () => {
    const google = source();
    const lato = family("google", "Lato");

    google.preview(lato);
    await settle();

    // A new text while the rows hold still: not asked for yet
    expect(google.preview(lato, "Lazy fox", false).state).toBe("loading");

    // Asked for, on its way
    expect(google.preview(lato, "Lazy fox").state).toBe("loading");
    await settle();

    expect(google.preview(lato, "Lazy fox").state).toBe("ready");

    // The characters that came in stay: the old text is still ready
    expect(google.preview(lato, "Lato", false).state).toBe("ready");
  });

  it("fails a family its stylesheet leaves out", async () => {
    const google = source();
    const lato = family("google", "Lato");

    vi.stubGlobal("fetch", async () => new Response(""));
    google.preview(lato);
    await settle();

    expect(google.preview(lato).state).toBe("failed");
  });

  it("asks for a screenful of rows in one stylesheet", async () => {
    const google = source();

    google.preview(family("google", "Lato"));
    google.preview(family("google", "Abel"));
    google.preview(family("google", "Buda", { weights: [300] }));
    await settle();

    expect(requests).toHaveLength(1);

    const params = requests[0].searchParams;

    expect(params.getAll("family")).toEqual([
      "Lato:wght@400",
      "Abel:wght@400",
      "Buda:wght@300",
    ]);

    // Every character of every name, once, and a space: the browser
    // takes a line's baseline from the first font that has one
    expect(params.get("text")).toBe(" ABLabdelotu");

    expect(shown()).toEqual([
      "fontex-google-lato-preview",
      "fontex-google-abel-preview",
      "fontex-google-buda-preview",
    ]);
  });

  it("hands the browser the bytes, not the address", async () => {
    source().preview(family("google", "Lato"));
    await settle();

    const [face] = page;

    // Chromium never lets go of a file it fetched for a face itself
    expect(face.source).toBeInstanceOf(ArrayBuffer);
    expect(face.status).toBe("loaded");
  });

  it("is loading until its font file came in", async () => {
    const google = source();
    const lato = family("google", "Lato");

    const { fetch } = globalThis;
    let answer = (): void => {};

    vi.stubGlobal("fetch", async (url: string) => {
      if (isFile(url)) await new Promise<void>((done) => (answer = done));

      return fetch(url);
    });

    google.preview(lato);
    await settle();
    expect(google.preview(lato).state).toBe("loading");

    answer();
    await settle();
    expect(google.preview(lato).state).toBe("ready");
  });

  it("fails a family whose font file can't be had", async () => {
    const google = source();
    const lato = family("google", "Lato");

    const { fetch } = globalThis;

    vi.stubGlobal("fetch", async (url: string) =>
      isFile(url) ? new Response(null, { status: 404 }) : fetch(url),
    );

    google.preview(lato);
    await settle();

    expect(google.preview(lato).state).toBe("failed");
    expect(page.size).toBe(0);
  });

  it("splits a long list into batches", async () => {
    const google = source();

    for (let i = 0; i < 50; i++) google.preview(family("google", `Font ${i}`));
    await settle();

    expect(
      requests.map((url) => url.searchParams.getAll("family").length),
    ).toEqual([24, 24, 2]);
  });

  it("doesn't ask again for what it has, or is fetching", async () => {
    const google = source();
    const lato = family("google", "Lato");

    google.preview(lato);
    google.preview(lato);
    await settle();
    google.preview(lato);
    google.preview(lato, "oat");
    await settle();

    expect(requests).toHaveLength(1);
  });

  it("fetches a style once, whatever comes between", async () => {
    const google = source();
    const lato = family("google", "Lato", { weights: [400, 700, 900] });
    const style = (weight: number) => ({ weight, italic: false });

    google.preview(lato, "Lato", true, style(700));
    await settle();
    google.preview(lato, "Lato", true, style(900));
    await settle();
    google.preview(lato, "Lato", true, style(700));
    google.preview(lato, "Lato", false, style(400));
    await settle();

    expect(
      requests.map((url) => url.searchParams.getAll("family")),
    ).toEqual([["Lato:wght@700"], ["Lato:wght@900"]]);
  });

  it("asks for two styles of a family in one stylesheet", async () => {
    const google = source();
    const lato = family("google", "Lato", { weights: [400], italics: [400] });

    google.preview(lato, "Lato", true, { weight: 400, italic: false });
    google.preview(lato, "Lato", true, { weight: 400, italic: true });
    await settle();

    expect(requests).toHaveLength(1);
    expect(requests[0].searchParams.getAll("family")).toEqual([
      "Lato:ital,wght@0,400;1,400",
    ]);
  });

  it("fetches the characters a new text adds", async () => {
    const google = source();
    const lato = family("google", "Lato");

    google.preview(lato);
    await settle();
    google.preview(lato, "Lazy fox");
    await settle();

    expect(requests).toHaveLength(2);
    expect(requests[1].searchParams.get("text")).toBe("fxyz");
  });

  it("fails, then asks again a while later", async () => {
    const google = source();
    const lato = family("google", "Lato");
    const now = vi.spyOn(Date, "now").mockReturnValue(0);

    online = false;
    google.preview(lato);
    await settle();

    // Said so at once, not asked again on every draw
    online = true;
    expect(google.preview(lato).state).toBe("failed");
    await settle();
    expect(requests).toHaveLength(1);

    now.mockReturnValue(60_000);
    expect(google.preview(lato).state).toBe("failed");
    await settle();

    expect(requests).toHaveLength(2);
    expect(page.size).toBe(1);
    expect(google.preview(lato).state).toBe("ready");
  });

  it("asks again for a preview that was released", async () => {
    const memory = new FontMemory();
    const google = new GoogleSource(
      NO_SNAPSHOT,
      new WebFonts(new FontCache(), memory),
    );

    const lato = family("google", "Lato");
    const abel = family("google", "Abel");

    google.preview(lato);
    google.preview(abel);
    await settle();

    // Lato is on screen, Abel has scrolled away
    memory.claim({}, [lato.id]);
    memory.release();

    expect(shown()).toEqual(["fontex-google-lato-preview"]);

    google.preview(lato);
    google.preview(abel);
    await settle();

    expect(requests).toHaveLength(2);
    expect(requests[1].searchParams.getAll("family")).toEqual([
      "Abel:wght@400",
    ]);
    expect(page.size).toBe(2);
  });

  it("draws a stored family with its own files, without the network", async () => {
    const storage = new FakeCacheStorage();
    const lato = family("google", "Lato");

    /** A new session over the same storage. */
    const open = async (): Promise<GoogleSource> => {
      const cache = new FontCache(storage);
      await cache.ready;

      return new GoogleSource(
        NO_SNAPSHOT,
        new WebFonts(cache, new FontMemory()),
      );
    };

    // Opened once: stored
    await (await open()).load(lato);

    requests = [];
    online = false;

    const google = await open();

    expect(google.preview(lato)).toEqual({
      family: "fontex-google-lato",
      state: "loading",
    });
    await settle();

    expect(requests).toHaveLength(0);
    expect(shown()).toContain("fontex-google-lato");
    expect(google.preview(lato).state).toBe("ready");
  });

  it("keeps its preview until the whole family is in", async () => {
    const storage = new FakeCacheStorage();
    const cache = new FontCache(storage);
    await cache.ready;

    const google = new GoogleSource(
      NO_SNAPSHOT,
      new WebFonts(cache, new FontMemory()),
    );
    const lato = family("google", "Lato");

    google.preview(lato);
    await settle();

    // Stored meanwhile, as a rating does; not on the page yet
    const loading = google.load(lato);

    expect(google.preview(lato)).toEqual({
      family: "fontex-google-lato-preview",
      state: "ready",
    });

    await loading;

    expect(google.preview(lato)).toEqual({
      family: "fontex-google-lato",
      state: "ready",
    });
  });
});
