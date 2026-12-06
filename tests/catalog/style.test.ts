import { describe, expect, it } from "vitest";

import {
  featureSettings,
  fontCss,
  knobAxes,
  snapToAxis,
} from "../../src/catalog";
import {
  faceStyles,
  parseStyleName,
  weightDescriptor,
} from "../../src/catalog/style";
import { family } from "./fixtures";

const WGHT = { tag: "wght", min: 100, default: 400, max: 900 };
const OPSZ = { tag: "opsz", min: 14, default: 14, max: 32 };

describe("knobAxes", () => {
  it("keeps the axes of a variable family", () => {
    const inter = family("google", "Inter", { axes: [OPSZ, WGHT] });

    expect(knobAxes(inter)).toEqual([OPSZ, WGHT]);
  });

  it("drops an axis pinned to one value", () => {
    const pinned = { tag: "slnt", min: 0, default: 0, max: 0 };

    expect(knobAxes(family("user", "Draft", { axes: [WGHT, pinned] }))).toEqual(
      [WGHT],
    );
  });

  it("turns static weights into a wght knob with stops", () => {
    const lato = family("google", "Lato", { weights: [100, 300, 700, 900] });

    expect(knobAxes(lato)).toEqual([
      {
        tag: "wght",
        min: 100,
        default: 300,
        max: 900,
        stops: [100, 300, 700, 900],
      },
    ]);
  });

  it("adds an ital knob when uprights and italics are separate faces", () => {
    const inter = family("google", "Inter", {
      axes: [WGHT],
      weights: [400],
      italics: [400],
    });
    const lato = family("google", "Lato", {
      weights: [400, 700],
      italics: [400],
    });

    const ital = { tag: "ital", min: 0, default: 0, max: 1, stops: [0, 1] };

    expect(knobAxes(inter)).toEqual([WGHT, ital]);
    expect(knobAxes(lato)[1]).toEqual(ital);
  });

  it("gives a one-face family no knobs", () => {
    expect(knobAxes(family("google", "Abel"))).toEqual([]);
    expect(
      knobAxes(family("google", "Molle", { weights: [], italics: [400] })),
    ).toEqual([]);
    expect(knobAxes(family("system", "Noto", { axes: undefined }))).toEqual([]);
  });

  it("leaves a real ital axis alone", () => {
    const ital = { tag: "ital", min: 0, default: 0, max: 1 };

    expect(knobAxes(family("registry", "Mona", { axes: [ital] }))).toEqual([
      ital,
    ]);
  });
});

describe("snapToAxis", () => {
  it("snaps to the nearest stop", () => {
    const [wght] = knobAxes(family("g", "Lato", { weights: [100, 400, 900] }));

    expect(snapToAxis(wght, 240)).toBe(100);
    expect(snapToAxis(wght, 260)).toBe(400);
    expect(snapToAxis(wght, 5000)).toBe(900);
  });

  it("clamps on a continuous axis", () => {
    expect(snapToAxis(WGHT, 451.5)).toBe(451.5);
    expect(snapToAxis(WGHT, 40)).toBe(100);
  });
});

describe("fontCss", () => {
  it("writes variation axes as settings, and the weight both ways", () => {
    const font = { family: "fontex-google-inter", axes: [OPSZ, WGHT] };

    expect(fontCss(font, { opsz: 20, wght: 650 })).toEqual({
      "font-family": '"fontex-google-inter"',
      "font-weight": "650",
      "font-style": "normal",
      "font-variation-settings": '"opsz" 20, "wght" 650',
      "font-synthesis": "none",
    });
  });

  it("leaves out an axis without a value", () => {
    const font = { family: "Inter", axes: [OPSZ, WGHT] };

    expect(fontCss(font, { wght: 400 })["font-variation-settings"]).toBe(
      '"wght" 400',
    );
  });

  it("writes a static family's knobs as properties only", () => {
    const lato = family("google", "Lato", {
      weights: [400, 700],
      italics: [400, 700],
    });
    const font = { family: "fontex-google-lato", axes: knobAxes(lato) };

    expect(fontCss(font, { wght: 700, ital: 1 })).toMatchObject({
      "font-weight": "700",
      "font-style": "italic",
      "font-variation-settings": "normal",
    });
    expect(fontCss(font, { wght: 400, ital: 0 })).toMatchObject({
      "font-weight": "400",
      "font-style": "normal",
    });
  });

  it("keeps the weight property inside what CSS accepts", () => {
    const wide = { tag: "wght", min: 0, default: 400, max: 2000 };
    const css = fontCss({ family: "Draft", axes: [wide] }, { wght: 1500 });

    expect(css["font-weight"]).toBe("1000");
    expect(css["font-variation-settings"]).toBe('"wght" 1500');
  });

  it("escapes the family name", () => {
    const css = fontCss({ family: 'Odd "Name"', axes: [] }, {});

    expect(css["font-family"]).toBe('"Odd \\"Name\\""');
  });
});

describe("weightDescriptor", () => {
  it("is the wght range of a variable face", () => {
    expect(weightDescriptor([OPSZ, WGHT])).toBe("100 900");
  });

  it("is one weight for a static face", () => {
    expect(weightDescriptor([], 700)).toBe("700");
    expect(weightDescriptor([OPSZ])).toBe("400");
  });
});

describe("parseStyleName", () => {
  it.each([
    ["Regular", 400, false],
    ["Book", 400, false],
    ["Italic", 400, true],
    ["Bold Oblique", 700, true],
    ["Thin", 100, false],
    ["ExtraLight", 200, false],
    ["Ultra Light Italic", 200, true],
    ["Light", 300, false],
    ["Medium", 500, false],
    ["SemiBold", 600, false],
    ["Demi", 600, false],
    ["Condensed Extra Bold Italic", 800, true],
    ["Black", 900, false],
    ["Heavy", 900, false],
    ["Condensed", 400, false],
  ])("reads %s", (style, weight, italic) => {
    expect(parseStyleName(style)).toEqual({ weight, italic });
  });
});

describe("faceStyles", () => {
  it("names every file of a static family", () => {
    const lato = family("google", "Lato", {
      weights: [400, 700],
      italics: [400],
    });

    expect(faceStyles(lato)).toEqual([
      { weight: 400, italic: false },
      { weight: 700, italic: false },
      { weight: 400, italic: true },
    ]);
  });

  it("names one upright and one italic file of a variable family", () => {
    const inter = family("google", "Inter", {
      axes: [WGHT],
      weights: [100, 400, 900],
      italics: [100, 400, 900],
    });

    expect(faceStyles(inter)).toEqual([
      { weight: 100, italic: false },
      { weight: 100, italic: true },
    ]);
  });
});

describe("featureSettings", () => {
  it("writes nothing while every feature is at its default", () => {
    expect(featureSettings({})).toBe("normal");
  });

  it("writes the forced features, on and off, in tag order", () => {
    expect(featureSettings({ ss01: true, liga: false, case: true })).toBe(
      '"case" 1, "liga" 0, "ss01" 1',
    );
  });

  it("keeps a tag with a space, as short tags are padded", () => {
    expect(featureSettings({ "cv1 ": true })).toBe('"cv1 " 1');
  });

  it("leaves out what isn't a feature tag", () => {
    expect(featureSettings({ 'a"; }': true, toolong: true, "": true })).toBe(
      "normal",
    );
  });
});
