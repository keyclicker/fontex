import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GoogleSource } from "../../src/catalog";
import { family } from "./fixtures";

/** Let queued microtasks and the fake fetches run. */
const settle = (): Promise<void> => new Promise((done) => setTimeout(done));

describe("GoogleSource.preview", () => {
  let requests: URL[];
  let css: string[];
  let online: boolean;

  beforeEach(() => {
    requests = [];
    css = [];
    online = true;

    // Answer like the CSS API: one rule per family asked for
    vi.stubGlobal("fetch", async (url: string) => {
      requests.push(new URL(url));
      if (!online) throw new TypeError("Failed to fetch");

      const rules = new URL(url).searchParams
        .getAll("family")
        .map((spec) => `@font-face { font-family: '${spec.split(":")[0]}'; }`);

      return new Response(rules.join("\n"));
    });

    // The one corner of the DOM `addCss` touches
    vi.stubGlobal("document", {
      createElement: () => ({ dataset: {} }),
      head: {
        append: (style: { textContent: string }) => css.push(style.textContent),
      },
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  const source = (): GoogleSource =>
    new GoogleSource(async () => ({ synced: "", subsets: [], families: [] }));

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

    expect(css[0]).toContain("font-family: 'fontex-google-lato-preview'");
    expect(css[0]).toContain("font-family: 'fontex-google-buda-preview'");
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
    expect(css).toHaveLength(1);
  });
});
