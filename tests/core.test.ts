import { readFileSync } from "node:fs";

import { describe, expect, it, vi } from "vitest";

import { FontReadError, preloadCore, readFont } from "../src/core";
import startCore from "../src/core/pkg/fontex_core.js";
import { interFile } from "./catalog/fixtures";

// ---------------------------------------------------------------------
// Fonts
// ---------------------------------------------------------------------

/** A test font of the crate; `core/tests/fixtures/make.py` made it. */
function fixture(name: string): Uint8Array {
  return readFileSync(`core/tests/fixtures/${name}`);
}

/** The error a read is rejected with. */
async function failure(read: Promise<unknown>): Promise<FontReadError> {
  const error = await read.then(
    () => undefined,
    (reason: unknown) => reason,
  );

  expect(error).toBeInstanceOf(FontReadError);

  return error as FontReadError;
}

// ---------------------------------------------------------------------
// Containers
// ---------------------------------------------------------------------

describe("containers", () => {
  it.each([
    ["variable.ttf", "ttf", "truetype"],
    ["variable.woff", "woff", "truetype"],
    ["variable.woff2", "woff2", "truetype"],
    ["static.otf", "otf", "cff"],
    ["collection.ttc", "ttc", "truetype"],
  ])("reads %s", async (name, format, outlines) => {
    const { container, names } = await readFont(fixture(name));

    expect(container).toMatchObject({ format, outlines, face: 0 });
    expect(names.family).toMatch(/^Fontex Test/);
  });

  it("reads the same font from TTF, WOFF and WOFF2", async () => {
    const { container: _, ...plain } = await readFont(fixture("variable.ttf"));

    for (const name of ["variable.woff", "variable.woff2"]) {
      const { container: _, ...packed } = await readFont(fixture(name));

      expect(packed, name).toEqual(plain);
    }
  });

  it("picks a face of a collection", async () => {
    const collection = fixture("collection.ttc");

    const first = await readFont(collection);
    const second = await readFont(collection, { face: 1 });

    expect(first.container.faceCount).toBe(2);
    expect(first.names.family).toBe("Fontex Test");
    expect(second.container).toMatchObject({ face: 1, outlines: "cff" });
    expect(second.names.family).toBe("Fontex Test CFF");
  });

  it("takes an ArrayBuffer as well as bytes", async () => {
    const bytes = fixture("static.otf");
    const buffer = Uint8Array.from(bytes).buffer;

    expect(await readFont(buffer)).toEqual(await readFont(bytes));
  });
});

// ---------------------------------------------------------------------
// The description
// ---------------------------------------------------------------------

describe("a variable font", () => {
  const font = readFont(fixture("variable.ttf"));

  it("has its names, typographic ones first", async () => {
    expect((await font).names).toMatchObject({
      family: "Fontex Test",
      style: "Thin",
      fullName: "Fontex Test Thin",
      postscriptName: "FontexTest-Thin",
      version: "Version 1.500",
      designer: "A Script",
      licenseUrl: "https://example.com/license",
      trademark: null,
    });
  });

  it("has every set of line metrics, and says which one rules", async () => {
    expect((await font).metrics).toMatchObject({
      unitsPerEm: 1000,
      glyphCount: 8,
      hhea: { ascender: 800, descender: -200, lineGap: 30 },
      typo: { ascender: 750, descender: -250, lineGap: 100 },
      win: { ascender: 900, descender: -300, lineGap: 0 },
      useTypoMetrics: true,
      lineSource: "typo",
      line: { ascender: 750, descender: -250, lineGap: 100 },
      xHeight: 520,
      capHeight: 700,
      italicAngle: -9.4,
      underline: { position: -75, thickness: 50 },
      strikeout: { position: 260, thickness: 50 },
      weightClass: 100,
      widthClass: 5,
      fixedPitch: true,
      boundingBox: { xMin: 50, yMin: 0, xMax: 500, yMax: 640 },
    });
  });

  it("has axes with the font's names for them", async () => {
    expect((await font).axes).toEqual([
      {
        tag: "wght",
        name: "Weight",
        min: 100,
        default: 100,
        max: 900,
        hidden: false,
      },
      {
        tag: "opsz",
        name: "Optical Size",
        min: 8,
        default: 14,
        max: 144,
        hidden: true,
      },
    ]);
  });

  it("has named instances, a value per axis", async () => {
    expect((await font).instances).toEqual([
      { name: "Thin", postscriptName: null, coordinates: [100, 14] },
      { name: "Black Display", postscriptName: null, coordinates: [900, 62.5] },
    ]);
  });

  it("covers its characters as ranges", async () => {
    expect((await font).coverage).toEqual({
      count: 7,
      ranges: [
        [0x20, 0x20],
        [0x41, 0x41],
        [0x56, 0x56],
        [0x61, 0x63],
        [0x3a9, 0x3a9],
      ],
    });
  });
});

describe("features", () => {
  const features = readFont(fixture("variable.ttf")).then((font) =>
    Object.fromEntries(font.features.map((feature) => [feature.tag, feature])),
  );

  it("lists each tag once, sorted", async () => {
    expect(Object.keys(await features)).toEqual([
      "XTRA",
      "cv01",
      "kern",
      "ss01",
    ]);
  });

  it("uses the font's own name for a stylistic set", async () => {
    expect((await features).ss01).toMatchObject({
      name: "Boxy a",
      namedByFont: true,
      default: "off",
      tables: ["GSUB"],
    });
  });

  it("uses the font's label and tooltip for a character variant", async () => {
    expect((await features).cv01).toMatchObject({
      name: "Alternate a",
      description: "The a, as a box",
      namedByFont: true,
    });
  });

  it("names and describes a registered feature itself", async () => {
    const { kern } = await features;

    expect(kern).toMatchObject({
      name: "Kerning",
      namedByFont: false,
      default: "on",
      tables: ["GPOS"],
    });
    expect(kern.description).toMatch(/^Adjusts the space between/);
  });

  it("names both tables of a feature that is in both", async () => {
    expect((await features).XTRA).toMatchObject({
      name: "XTRA",
      default: "off",
      tables: ["GSUB", "GPOS"],
    });
  });
});

// ---------------------------------------------------------------------
// Real fonts
// ---------------------------------------------------------------------

describe("a real WOFF2 web font", () => {
  const inter = readFont(interFile("latin"));

  it("is Inter, with its two axes", async () => {
    const { container, names, axes } = await inter;

    expect(container).toMatchObject({ format: "woff2", outlines: "truetype" });
    expect(names.family).toBe("Inter");
    expect(axes).toEqual([
      {
        tag: "opsz",
        name: "Optical size",
        min: 14,
        default: 14,
        max: 32,
        hidden: false,
      },
      {
        tag: "wght",
        name: "Weight",
        min: 100,
        default: 400,
        max: 900,
        hidden: false,
      },
    ]);
  });

  it("has nine named weights at the smallest optical size", async () => {
    const { instances } = await inter;

    expect(instances.map((instance) => instance.name)).toEqual([
      "Thin",
      "ExtraLight",
      "Light",
      "Regular",
      "Medium",
      "SemiBold",
      "Bold",
      "ExtraBold",
      "Black",
    ]);
    expect(instances[6].coordinates).toEqual([14, 700]);
  });

  it("has features in both layout tables", async () => {
    const { features } = await inter;
    const tags = features.map((feature) => feature.tag);

    expect(tags).toEqual(expect.arrayContaining(["calt", "kern", "tnum"]));
    expect(features.every((feature) => feature.description)).toBe(true);
  });

  it("covers basic Latin", async () => {
    const { coverage, metrics, warnings } = await inter;

    expect(coverage.ranges).toContainEqual([0x20, 0x7e]);
    expect(metrics.unitsPerEm).toBe(2048);
    expect(warnings).toEqual([]);
  });
});

// ---------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------

describe("bad input", () => {
  it("rejects a file that isn't a font", async () => {
    const page = new TextEncoder().encode("<!doctype html><html></html>");
    const error = await failure(readFont(page));

    expect(error.code).toBe("not-a-font");
    expect(error.message).toBe("Not a TTF, OTF, TTC, WOFF or WOFF2 file");
  });

  it("rejects an empty file", async () => {
    expect((await failure(readFont(new Uint8Array()))).code).toBe("not-a-font");
  });

  it.each([
    "variable.ttf",
    "variable.woff",
    "variable.woff2",
    "collection.ttc",
  ])("rejects %s cut in half", async (name) => {
    const bytes = fixture(name);
    const error = await failure(readFont(bytes.subarray(0, bytes.length / 2)));

    expect(error.code).toBe("malformed");
  });

  it("rejects a WOFF2 with a flipped byte in its Brotli stream", async () => {
    const bytes = Uint8Array.from(fixture("variable.woff2"));
    bytes[bytes.length - 20] ^= 0xff;

    expect((await failure(readFont(bytes))).code).toBe("malformed");
  });

  it("rejects a face the file doesn't have", async () => {
    const error = await failure(
      readFont(fixture("collection.ttc"), { face: 2 }),
    );

    expect(error.code).toBe("no-such-face");
    expect(error.message).toMatch(/has 2 faces/);
  });

  it("keeps reading after an error", async () => {
    await failure(readFont(new Uint8Array(64)));

    expect((await readFont(fixture("static.otf"))).names.style).toBe("Bold");
  });
});

// ---------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------

describe("loading", () => {
  it("can be loaded ahead, any number of times", async () => {
    await Promise.all([preloadCore(), preloadCore()]);
  });

  it("reads many files at once on one instance", async () => {
    const names = ["variable.ttf", "variable.woff2", "static.otf"];
    const fonts = await Promise.all(
      names.map((name) => readFont(fixture(name))),
    );

    expect(fonts.map((font) => font.container.format)).toEqual([
      "ttf",
      "woff2",
      "otf",
    ]);
  });

  it("gives back the memory a large file took", async () => {
    vi.useFakeTimers();

    // Asked to start again, the glue hands out the live core instead
    const size = async (): Promise<number> =>
      (await startCore({ module_or_path: "" })).memory.buffer.byteLength;

    const large = new Uint8Array(8 * 1024 * 1024);
    large.set(fixture("static.otf"));

    await readFont(large);
    expect(await size()).toBeGreaterThan(large.length);

    vi.runAllTimers();
    vi.useRealTimers();
    expect(await size()).toBeLessThan(large.length);

    expect((await readFont(fixture("static.otf"))).names.style).toBe("Bold");
  });
});
