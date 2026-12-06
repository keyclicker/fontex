import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  describeChoice,
  type FeatureRow,
  filterFeatures,
  flip,
  isOn,
  listFeatures,
} from "../../src/compare/features";
import { readFont } from "../../src/core";
import { feature } from "../catalog/fixtures";

const on = { default: "on" } as const;

/** Tags of a list's groups, as `title: tag tag`. */
function outline(groups: { title: string; rows: FeatureRow[] }[]): string[] {
  return groups.map(
    ({ title, rows }) => `${title}: ${rows.map((row) => row.tag).join(" ")}`,
  );
}

describe("listFeatures", () => {
  it("groups features, the most used groups and tags first", () => {
    const { groups } = listFeatures({
      a: [
        "aalt",
        "calt",
        "case",
        "cv02",
        "cv01",
        "dlig",
        "kern",
        "liga",
        "onum",
        "ss02",
        "ss01",
        "tnum",
        "XTRA",
        "zero",
      ].map((tag) => feature(tag)),
    });

    expect(outline(groups)).toEqual([
      "Ligatures: liga dlig",
      "Figures: onum tnum zero",
      "Case: case",
      "Stylistic sets: ss01 ss02",
      "Character variants: cv01 cv02",
      "Alternates: calt aalt",
      "Other: XTRA kern",
    ]);
  });

  it("keeps the features of the shaper apart", () => {
    const list = listFeatures({
      a: [
        feature("init", { default: "shaper" }),
        feature("fina", { default: "shaper" }),
        feature("liga", on),
      ],
    });

    expect(outline(list.groups)).toEqual(["Ligatures: liga"]);
    expect(list.shaper).toEqual(["fina", "init"]);
    expect(list.groups[0].rows[0].default).toBe(true);
  });

  it("lists what either font has, and says which", () => {
    const { groups } = listFeatures({
      a: [feature("ss01", { name: "Open digits" }), feature("liga", on)],
      b: [feature("ss01", { name: "Flat top" }), feature("onum")],
    });

    const rows = groups.flatMap((group) => group.rows);

    expect(rows.map(({ tag, fonts }) => [tag, fonts])).toEqual([
      ["liga", ["a"]],
      ["onum", ["b"]],
      ["ss01", ["a", "b"]],
    ]);
    expect(rows[2].name).toBe("Open digits / Flat top");
  });

  it("names a shared feature once when the fonts agree", () => {
    const { groups } = listFeatures({
      a: [feature("liga", { name: "Standard Ligatures" })],
      b: [feature("liga", { name: "Standard Ligatures" })],
    });

    expect(groups[0].rows[0].name).toBe("Standard Ligatures");
  });

  it("keeps a row for a choice no font on screen has", () => {
    const { groups } = listFeatures({ a: [feature("liga", on)] }, [
      "ss05",
      "liga",
    ]);

    expect(outline(groups)).toEqual([
      "Ligatures: liga",
      "Not in this font: ss05",
    ]);
    expect(groups[1].rows[0].fonts).toEqual([]);
  });

  it("orders the features of a real font", async () => {
    const inter = await readFont(
      readFileSync(
        "node_modules/@fontsource-variable/inter/files/" +
          "inter-latin-opsz-normal.woff2",
      ),
    );

    const { groups, shaper } = listFeatures({ a: inter.features });

    expect(outline(groups)).toEqual([
      "Figures: pnum tnum frac numr dnom",
      "Alternates: calt",
      "Other: ccmp kern locl mark mkmk",
    ]);
    expect(shaper).toEqual([]);
  });
});

describe("filterFeatures", () => {
  const { groups } = listFeatures({
    a: [
      feature("tnum", { name: "Tabular Figures" }),
      feature("onum", { name: "Oldstyle Figures" }),
      feature("ss01", { name: "Open digits" }),
    ],
  });

  it("matches the tag or every word of the name, in any case", () => {
    expect(outline(filterFeatures(groups, "FIG tab"))).toEqual([
      "Figures: tnum",
    ]);
    expect(outline(filterFeatures(groups, "ss0"))).toEqual([
      "Stylistic sets: ss01",
    ]);
  });

  it("keeps everything for an empty filter, nothing for a miss", () => {
    expect(filterFeatures(groups, " ")).toEqual(groups);
    expect(filterFeatures(groups, "swash")).toEqual([]);
  });
});

describe("feature choices", () => {
  const [liga, ss01] = listFeatures({
    a: [feature("liga", on), feature("ss01")],
  }).groups.flatMap((group) => group.rows);

  const [gone] = listFeatures({}, ["ss09"]).groups[0].rows;

  it("applies the default until the user chooses", () => {
    expect(isOn(liga, undefined)).toBe(true);
    expect(isOn(ss01, undefined)).toBe(false);
    expect(isOn(liga, false)).toBe(false);
    expect(isOn(ss01, true)).toBe(true);
  });

  it("forces the other state, then goes back to the default", () => {
    expect(flip(ss01, undefined)).toBe(true);
    expect(flip(ss01, true)).toBeUndefined();

    expect(flip(liga, undefined)).toBe(false);
    expect(flip(liga, false)).toBeUndefined();
  });

  it("never stores a choice that equals the default", () => {
    // Forced on though on by default, as an older state may hold
    expect(flip(liga, true)).toBe(false);
  });

  it("can only hand back a choice that outlived its font", () => {
    expect(flip(gone, true)).toBeUndefined();
    expect(flip(gone, false)).toBeUndefined();
  });

  it("says what a switch shows", () => {
    expect(describeChoice(liga, undefined)).toBe("On by default");
    expect(describeChoice(ss01, undefined)).toBe("Off by default");
    expect(describeChoice(ss01, true)).toBe("On: the default is off");
    expect(describeChoice(liga, false)).toBe("Off: the default is on");
    expect(describeChoice(gone, true)).toBe("Forced on");
  });
});
