import { afterEach, describe, expect, it, vi } from "vitest";

import {
  Catalog,
  drawnStyle,
  faceKey,
  faceStyle,
  FontMemory,
  matchWeight,
  mergeCoverage,
  mergeFeatures,
  mergeInfo,
  WebFonts,
} from "../../src/catalog";
import { type FaceSpec, FontCache } from "../../src/catalog/cache";
import { filesOf, readFace } from "../../src/catalog/info";
import {
  FakeCacheStorage,
  fakePage,
  FakeSource,
  family,
  feature,
  fontInfo,
  interFile,
} from "./fixtures";


// ---------------------------------------------------------------------
// Faces
// ---------------------------------------------------------------------

describe("drawnStyle", () => {
  const WGHT = { tag: "wght", min: 300, default: 400, max: 800 };

  const lato = family("google", "Lato", {
    weights: [100, 300, 400, 700, 900],
    italics: [100, 300, 400, 700, 900],
  });
  const abel = family("google", "Abel", { weights: [400] });
  const molle = family("google", "Molle", { weights: [], italics: [400] });
  const inter = family("google", "Inter", { axes: [WGHT], italics: [400] });

  it("keeps a style the family has", () => {
    const style = { weight: 700, italic: true };

    expect(drawnStyle(lato, style)).toEqual(style);
  });

  it("matches a missing weight the way the browser would", () => {
    expect(drawnStyle(lato, { weight: 600, italic: false })).toEqual({
      weight: 700,
      italic: false,
    });

    expect(drawnStyle(lato, { weight: 200, italic: false }).weight).toBe(100);
  });

  it("draws upright where there is no italic, never a fake one", () => {
    expect(drawnStyle(abel, { weight: 700, italic: true })).toEqual({
      weight: 400,
      italic: false,
    });
  });

  it("draws italic where that is all there is", () => {
    expect(drawnStyle(molle, { weight: 400, italic: false })).toEqual({
      weight: 400,
      italic: true,
    });
  });

  it("takes a weight into the range of a `wght` axis", () => {
    const at = (weight: number) =>
      drawnStyle(inter, { weight, italic: true }).weight;

    expect([at(100), at(550), at(900)]).toEqual([300, 550, 800]);
  });

  it("passes the style through for a family that lists none", () => {
    const file = family("user", "Mine.otf", { weights: [], italics: [] });
    const style = { weight: 900, italic: true };

    expect(drawnStyle(file, style)).toBe(style);
  });
});

describe("matchWeight", () => {
  it("takes the weight when the family has it", () => {
    expect(matchWeight([300, 400, 700], 700)).toBe(700);
  });

  it("looks up to 500 first around regular, then lighter", () => {
    expect(matchWeight([300, 500, 700], 400)).toBe(500);
    expect(matchWeight([300, 700], 400)).toBe(300);
    expect(matchWeight([700, 900], 450)).toBe(700);
  });

  it("prefers lighter below 400 and heavier above 500", () => {
    expect(matchWeight([100, 400], 300)).toBe(100);
    expect(matchWeight([400, 900], 300)).toBe(400);
    expect(matchWeight([400, 900], 600)).toBe(900);
    expect(matchWeight([300, 400], 600)).toBe(400);
  });
});

describe("faceStyle", () => {
  const lato = family("google", "Lato", {
    weights: [300, 400, 700],
    italics: [400],
  });

  it("picks a static face by weight and slant", () => {
    expect(faceStyle(lato, { wght: 700, ital: 0 })).toEqual({
      italic: false,
      weight: 700,
    });
    expect(faceStyle(lato, { wght: 400, ital: 1 })).toEqual({ italic: true });
  });

  it("stays on one face along a weight axis", () => {
    const inter = family("registry", "Inter", {
      axes: [{ tag: "wght", min: 100, default: 400, max: 900 }],
      weights: [100, 400, 900],
      italics: [100, 400, 900],
    });

    expect(faceStyle(inter, { wght: 650 })).toEqual({ italic: false });
    expect(faceStyle(inter, { wght: 650, ital: 1 })).toEqual({ italic: true });
  });

  it("has no italic face where italic is an axis", () => {
    const mona = family("registry", "Mona Sans", {
      axes: [{ tag: "ital", min: 0, default: 0, max: 1 }],
    });

    expect(faceStyle(mona, { ital: 1 })).toEqual({ italic: false });
  });

  it("takes the only face of a family without knobs", () => {
    expect(faceStyle(family("user", "Draft", { weights: [] }), {})).toEqual({
      italic: false,
    });
    expect(
      faceStyle(
        family("google", "Slanted", { weights: [], italics: [400] }),
        {},
      ),
    ).toEqual({ italic: true });
  });

  it("tells faces apart in a key", () => {
    expect(faceKey({ italic: false })).toBe("normal");
    expect(faceKey({ italic: true, weight: 700 })).toBe("italic 700");
  });
});

describe("filesOf", () => {
  const files = [
    { url: "regular", descriptors: { style: "normal", weight: "400" } },
    { url: "bold", descriptors: { style: "normal", weight: "700" } },
    { url: "italic", descriptors: { style: "italic", weight: "400" } },
    { url: "variable", descriptors: { style: "normal", weight: "100 900" } },
  ];

  it("keeps the files of one static face", () => {
    expect(filesOf(files, { italic: false, weight: 700 })).toEqual([files[1]]);
    expect(filesOf(files, { italic: true, weight: 400 })).toEqual([files[2]]);
  });

  it("keeps every file of the slant when weight is an axis", () => {
    expect(filesOf(files, { italic: true })).toEqual([files[2]]);
    expect(filesOf(files.slice(3), { italic: false })).toEqual([files[3]]);
  });
});

// ---------------------------------------------------------------------
// Merging
// ---------------------------------------------------------------------

describe("mergeCoverage", () => {
  it("joins ranges that overlap or touch, and counts once", () => {
    expect(
      mergeCoverage([
        {
          count: 0,
          ranges: [
            [65, 70],
            [100, 100],
          ],
        },
        {
          count: 0,
          ranges: [
            [32, 32],
            [68, 80],
            [81, 90],
          ],
        },
      ]),
    ).toEqual({
      count: 28,
      ranges: [
        [32, 32],
        [65, 90],
        [100, 100],
      ],
    });
  });

  it("is empty for fonts that cover nothing", () => {
    expect(mergeCoverage([{ count: 0, ranges: [] }])).toEqual({
      count: 0,
      ranges: [],
    });
  });
});

describe("mergeFeatures", () => {
  it("lists every tag once, sorted, with the tables that have it", () => {
    const merged = mergeFeatures([
      [feature("liga"), feature("kern", { tables: ["GPOS"] })],
      [feature("kern", { tables: ["GSUB"] }), feature("case")],
    ]);

    expect(merged.map(({ tag }) => tag)).toEqual(["case", "kern", "liga"]);
    expect(merged[1].tables).toEqual(["GSUB", "GPOS"]);
  });

  it("prefers the font's own name for a feature", () => {
    const named = feature("ss01", { name: "Open digits", namedByFont: true });

    for (const lists of [
      [[feature("ss01")], [named]],
      [[named], [feature("ss01")]],
    ]) {
      expect(mergeFeatures(lists)[0]).toMatchObject({ name: "Open digits" });
    }
  });
});

describe("mergeInfo", () => {
  it("takes the first file's names and sums up the rest", () => {
    const latin = fontInfo({
      features: [feature("liga")],
      coverage: { count: 2, ranges: [[65, 66]] },
      warnings: ["GDEF: cut short"],
    });
    latin.names.family = "Lato";
    latin.metrics.glyphCount = 10;

    const cyrillic = fontInfo({
      features: [feature("locl")],
      coverage: { count: 1, ranges: [[1040, 1040]] },
      warnings: ["GDEF: cut short"],
    });
    cyrillic.metrics.glyphCount = 5;

    const merged = mergeInfo([latin, cyrillic], 3);

    expect(merged.names.family).toBe("Lato");
    expect(merged.metrics.glyphCount).toBe(15);
    expect(merged.features.map(({ tag }) => tag)).toEqual(["liga", "locl"]);
    expect(merged.coverage.count).toBe(3);
    expect(merged.warnings).toEqual(["GDEF: cut short"]);
    expect(merged).toMatchObject({ files: 2, unread: 3 });
  });

  it("reads the script subsets of a real web font as one face", async () => {
    const latin = await readFace([interFile("latin")]);
    const both = await readFace([interFile("latin"), interFile("cyrillic")]);

    const cyrillic = both.coverage.count - latin.coverage.count;

    expect(latin.coverage.ranges).not.toContainEqual([0x410, 0x44f]);
    expect(cyrillic).toBeGreaterThan(90);
    expect(both.names.family).toBe("Inter");
    expect(both.files).toBe(2);
  });
});

// ---------------------------------------------------------------------
// Sources
// ---------------------------------------------------------------------

describe("WebFonts.info", () => {
  const LATIN = "https://fonts.test/inter-latin.woff2";
  const CYRILLIC = "https://fonts.test/inter-cyrillic.woff2";
  const ITALIC = "https://fonts.test/inter-italic.woff2";

  const FACES: FaceSpec[] = [
    { url: LATIN, descriptors: { style: "normal" }, eager: true },
    { url: CYRILLIC, descriptors: { style: "normal" }, eager: false },
    { url: ITALIC, descriptors: { style: "italic" }, eager: true },
  ];

  afterEach(() => vi.unstubAllGlobals());

  /** A loader with Inter loaded, and the requests made since. */
  async function openWeb() {
    const requests: string[] = [];

    fakePage();
    vi.stubGlobal("fetch", async (url: string) => {
      requests.push(url);

      return new Response(interFile(url === CYRILLIC ? "cyrillic" : "latin"));
    });

    const storage = new FakeCacheStorage();
    const web = new WebFonts(new FontCache(storage), new FontMemory());

    await web.load("registry:inter", async () => FACES);
    requests.length = 0;

    const info = (whole: boolean) =>
      web.info("registry:inter", async () => FACES, { italic: false }, whole);

    return { info, requests, storage };
  }

  it("reads the stored files of the face, and fetches nothing", async () => {
    const { info, requests } = await openWeb();
    const part = await info(false);

    expect(requests).toEqual([]);
    expect(part).toMatchObject({ files: 1, unread: 1 });
    expect(part.names.family).toBe("Inter");
  });

  it("fetches and stores the other files when asked for all", async () => {
    const { info, requests, storage } = await openWeb();

    const part = await info(false);
    const whole = await info(true);

    expect(requests).toEqual([CYRILLIC]);
    expect(whole).toMatchObject({ files: 2, unread: 0 });
    expect(whole.coverage.count).toBeGreaterThan(part.coverage.count);
    expect(storage.files.has(`registry:inter ${CYRILLIC}`)).toBe(true);
  });

  it("says so when the family has no such face", async () => {
    const fonts = new WebFonts();

    vi.stubGlobal("fetch", async () => new Response(interFile("latin")));

    await expect(
      fonts.info(
        "registry:inter",
        async () => FACES.slice(0, 1),
        { italic: true },
        false,
      ),
    ).rejects.toThrow("no such face");
  });
});

describe("Catalog.info", () => {
  const LATO = family("fake", "Lato");
  const style = { italic: false };

  async function openCatalog() {
    const source = new FakeSource("fake", [LATO]);
    const catalog = new Catalog([source]);

    await catalog.refresh();

    return { source, catalog };
  }

  it("asks the source once per face", async () => {
    const { source, catalog } = await openCatalog();

    const first = await catalog.info(LATO.id, style);

    expect(await catalog.info(LATO.id, style)).toBe(first);
    expect(source.asked).toEqual(["fake:lato false undefined false"]);

    await catalog.info(LATO.id, { italic: true });
    expect(source.asked).toHaveLength(2);
  });

  it("reads the rest only when asked to, and only if there is a rest", async () => {
    const { source, catalog } = await openCatalog();

    // Nothing left unread: the part is the whole
    await catalog.info(LATO.id, style, true);
    expect(source.asked).toHaveLength(1);

    source.unread = 2;

    const part = await catalog.info(LATO.id, { italic: true });
    const whole = await catalog.info(LATO.id, { italic: true }, true);

    expect(part.unread).toBe(2);
    expect(whole.unread).toBe(0);
    expect(source.asked).toHaveLength(3);

    // What is known whole answers for the part from then on
    expect(await catalog.info(LATO.id, { italic: true })).toBe(whole);
  });

  it("asks again once the source says its fonts changed", async () => {
    const { source, catalog } = await openCatalog();

    await catalog.info(LATO.id, style);
    source.relist([LATO]);
    await catalog.info(LATO.id, style);

    expect(source.asked).toHaveLength(2);
  });

  it("rejects for a font it doesn't know", async () => {
    const { catalog } = await openCatalog();

    await expect(catalog.info("fake:gone", style)).rejects.toThrow(
      "Unknown font",
    );
  });
});
