import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FontMemory, GoogleSource, WebFonts } from "../../src/catalog";
import { FontCache } from "../../src/catalog/cache";
import { FakeCacheStorage, type FakeFace, fakePage, family } from "./fixtures";

/** Let queued microtasks and the fake fetches run. */
const settle = (): Promise<void> => new Promise((done) => setTimeout(done));

describe("GoogleSource.preview", () => {
  let requests: URL[];
  let page: Set<FakeFace>;
  let online: boolean;

  beforeEach(() => {
    requests = [];
    online = true;
    page = fakePage();

    // Answer like the CSS API: one rule per family asked for
    vi.stubGlobal("fetch", async (url: string) => {
      requests.push(new URL(url));
      if (!online) throw new TypeError("Failed to fetch");

      const rules = new URL(url).searchParams.getAll("family").map((spec) => {
        const name = spec.split(":")[0];

        return (
          `@font-face { font-family: '${name}'; ` +
          `src: url(https://fonts.test/${name}.woff2); }`
        );
      });

      return new Response(rules.join("\n"));
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  const NO_SNAPSHOT = async () => ({ synced: "", subsets: [], families: [] });

  const source = (): GoogleSource => new GoogleSource(NO_SNAPSHOT);

  /** Names of the CSS families on the page. */
  const shown = (): string[] => [...page].map((face) => face.family);

  it("names the preview family at once", () => {
    expect(source().preview(family("google", "Lato"))).toBe(
      "fontex-google-lato-preview",
    );
  });

  it("only names the family when told not to fetch", async () => {
    const google = source();
    const lato = family("google", "Lato");

    expect(google.preview(lato, "Lato", false)).toBe(
      "fontex-google-lato-preview",
    );
    await settle();

    expect(requests).toHaveLength(0);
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

    // Every character of every name, once
    expect(params.get("text")).toBe("ABLabdelotu");

    expect(shown()).toEqual([
      "fontex-google-lato-preview",
      "fontex-google-abel-preview",
      "fontex-google-buda-preview",
    ]);
  });

  it("leaves the font files to the browser", async () => {
    source().preview(family("google", "Lato"));
    await settle();

    const [face] = page;

    // Fetched when a row draws with it, not before
    expect(face.source).toBe('url("https://fonts.test/Lato.woff2")');
    expect(face.status).toBe("unloaded");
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
    expect(requests[1].searchParams.get("text")).toBe(" fxyz");
  });

  it("asks again after a failed fetch", async () => {
    const google = source();
    const lato = family("google", "Lato");

    online = false;
    google.preview(lato);
    await settle();

    online = true;
    google.preview(lato);
    await settle();

    expect(requests).toHaveLength(2);
    expect(page.size).toBe(1);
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

    expect(google.preview(lato)).toBe("fontex-google-lato");
    await settle();

    expect(requests).toHaveLength(0);
    expect(shown()).toContain("fontex-google-lato");
  });
});
