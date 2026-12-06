import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { CATEGORIES, type Family, GoogleSource } from "../../src/catalog";
import {
  googleCssUrl,
  googleFamilySpec,
  googlePreviewSpec,
  renameFamilies,
} from "../../src/catalog/google";
import {
  decodeSnapshot,
  type GoogleSnapshot,
} from "../../src/catalog/google-snapshot";
import { family } from "./fixtures";

const HUNDREDS = [100, 200, 300, 400, 500, 600, 700, 800, 900];

const OPSZ = { tag: "opsz", min: 14, default: 14, max: 32 };
const WGHT = { tag: "wght", min: 100, default: 400, max: 900 };

describe("googleFamilySpec", () => {
  it("asks for the full range of every axis", () => {
    const inter = family("google", "Inter", {
      axes: [OPSZ, WGHT],
      weights: HUNDREDS,
    });

    expect(googleFamilySpec(inter)).toBe("Inter:opsz,wght@14..32,100..900");
  });

  it("adds an italic face when the family has one", () => {
    const inter = family("google", "Inter", {
      axes: [OPSZ, WGHT],
      weights: HUNDREDS,
      italics: HUNDREDS,
    });

    expect(googleFamilySpec(inter)).toBe(
      "Inter:ital,opsz,wght@0,14..32,100..900;1,14..32,100..900",
    );
  });

  it("sorts registered axes before custom ones", () => {
    const fraunces = family("google", "Fraunces", {
      axes: [
        { tag: "SOFT", min: 0, default: 0, max: 100 },
        { tag: "WONK", min: 0, default: 0, max: 1 },
        { tag: "opsz", min: 9, default: 14, max: 144 },
        WGHT,
      ],
      weights: HUNDREDS,
    });

    expect(googleFamilySpec(fraunces)).toBe(
      "Fraunces:opsz,wght,SOFT,WONK@9..144,100..900,0..100,0..1",
    );
  });

  it("lists every face of a static family", () => {
    const lato = family("google", "Lato", {
      weights: [300, 400, 700],
      italics: [400],
    });

    expect(googleFamilySpec(lato)).toBe(
      "Lato:ital,wght@0,300;0,400;0,700;1,400",
    );
    expect(googleFamilySpec(family("google", "Abel"))).toBe("Abel:wght@400");
  });

  it("handles an italic-only family", () => {
    const molle = family("google", "Molle", { weights: [], italics: [400] });

    expect(googleFamilySpec(molle)).toBe("Molle:ital,wght@1,400");
  });

  it("pins the weight of a variable family without a wght axis", () => {
    const tilt = family("google", "Tilt Neon", {
      axes: [
        { tag: "XROT", min: -45, default: 0, max: 45 },
        { tag: "YROT", min: -45, default: 0, max: 45 },
      ],
    });

    expect(googleFamilySpec(tilt)).toBe(
      "Tilt Neon:wght,XROT,YROT@400,-45..45,-45..45",
    );
  });
});

describe("googlePreviewSpec", () => {
  it("asks for the upright closest to regular", () => {
    const buda = family("google", "Buda", { weights: [300] });
    const lato = family("google", "Lato", { weights: [100, 400, 900] });

    expect(googlePreviewSpec(buda)).toBe("Buda:wght@300");
    expect(googlePreviewSpec(lato)).toBe("Lato:wght@400");
  });

  it("falls back to an italic when that is all there is", () => {
    const molle = family("google", "Molle", { weights: [], italics: [400] });

    expect(googlePreviewSpec(molle)).toBe("Molle:ital,wght@1,400");
  });
});

describe("googleCssUrl", () => {
  it("encodes families the way the API reads them", () => {
    expect(
      googleCssUrl(["Source Serif 4:ital,wght@0,400;1,400", "Abel:wght@400"]),
    ).toBe(
      "https://fonts.googleapis.com/css2" +
        "?family=Source+Serif+4:ital,wght@0,400;1,400" +
        "&family=Abel:wght@400&display=swap",
    );
  });

  it("asks for a text subset", () => {
    expect(googleCssUrl(["Abel:wght@400"], "A &é")).toBe(
      "https://fonts.googleapis.com/css2" +
        "?family=Abel:wght@400&text=A%20%26%C3%A9&display=swap",
    );
  });
});

describe("renameFamilies", () => {
  it("renames each family it knows", () => {
    const css =
      "@font-face {\n  font-family: 'Inter';\n  src: url(a.woff2);\n}\n" +
      "@font-face {\n  font-family: 'Source Serif 4';\n}\n" +
      "@font-face {\n  font-family: 'Lato';\n}\n";

    const renamed = renameFamilies(
      css,
      new Map([
        ["Inter", "fontex-google-inter"],
        ["Source Serif 4", "fontex-google-source-serif-4"],
      ]),
    );

    expect(renamed).toContain("font-family: 'fontex-google-inter';");
    expect(renamed).toContain("font-family: 'fontex-google-source-serif-4';");
    expect(renamed).toContain("font-family: 'Lato';");
    expect(renamed).toContain("src: url(a.woff2);");
  });
});

describe("google-fonts.json", () => {
  const snapshot = JSON.parse(
    readFileSync("src/catalog/google-fonts.json", "utf8"),
  ) as GoogleSnapshot;
  const families = decodeSnapshot(snapshot);
  const find = (id: string): Family | undefined =>
    families.find((candidate) => candidate.id === id);

  it("is small and dated", () => {
    const size = readFileSync("src/catalog/google-fonts.json").length;

    expect(size).toBeLessThan(400 * 1024);
    expect(snapshot.synced).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("holds the whole library, each family under its own id", () => {
    expect(families.length).toBeGreaterThan(1500);
    expect(new Set(families.map(({ id }) => id)).size).toBe(families.length);
  });

  it("gives every family a category, a face and sane axes", () => {
    for (const { name, category, weights, italics, axes } of families) {
      expect(CATEGORIES, name).toContain(category);
      expect(weights.length + italics.length, name).toBeGreaterThan(0);

      for (const axis of axes ?? []) {
        expect(axis.tag, name).toMatch(/^[A-Za-z0-9]{4}$/);
        expect(axis.min, name).toBeLessThanOrEqual(axis.default);
        expect(axis.default, name).toBeLessThanOrEqual(axis.max);
      }
    }
  });

  it("resolves subsets to names", () => {
    for (const { name, subsets } of families) {
      expect(subsets, name).not.toContain(undefined);
    }

    expect(find("google:inter")?.subsets).toContain("cyrillic");
  });

  it("knows Inter as Google ships it", () => {
    expect(find("google:inter")).toMatchObject({
      name: "Inter",
      category: "sans",
      axes: [OPSZ, WGHT],
      weights: HUNDREDS,
      italics: HUNDREDS,
      designers: ["Rasmus Andersson"],
      license: "OFL-1.1",
    });
  });

  it("knows a static family by its faces", () => {
    expect(find("google:lato")).toMatchObject({
      axes: [],
      weights: [100, 300, 400, 700, 900],
      italics: [100, 300, 400, 700, 900],
    });
  });

  it("lists through the source", async () => {
    const source = new GoogleSource(async () => snapshot);

    expect(await source.status()).toBe("ready");
    expect(await source.list()).toEqual(families);
  });
});
