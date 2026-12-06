import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { mergeInfo } from "../../src/catalog";
import {
  alignFacts,
  describeFace,
  type FactGroup,
  instanceAt,
  instancesOf,
  summarize,
} from "../../src/inspect/about";
import { readFont } from "../../src/core";
import { fontInfo } from "../catalog/fixtures";

/** The core's variable test font, as one face. */
async function variable() {
  return mergeInfo([
    await readFont(readFileSync("core/tests/fixtures/variable.ttf")),
  ]);
}

/** A group's facts as `label: value`. */
function facts(groups: FactGroup[], title: string): string[] {
  const group = groups.find((one) => one.title === title);

  return (group?.facts ?? []).map(({ label, value }) => `${label}: ${value}`);
}

describe("describeFace", () => {
  it("lays out names, metrics, contents and axes of a real font", async () => {
    const groups = describeFace(await variable());

    expect(groups.map(({ title }) => title)).toEqual([
      "Names",
      "Metrics",
      "Widths and classes",
      "Contents",
      "Axes",
    ]);

    expect(facts(groups, "Names")).toContain("Family: Fontex Test");
    expect(facts(groups, "Names")).toContain("Format: TTF, TrueType outlines");
    expect(facts(groups, "Contents")).toContain("Characters: 7");
    expect(facts(groups, "Axes")).toEqual([
      "wght: 100 to 900, default 100",
      "opsz: 8 to 144, default 14",
    ]);
  });

  it("leaves out what the font doesn't state", () => {
    const groups = describeFace(mergeInfo([fontInfo()]));

    expect(facts(groups, "Names")).toEqual(["Format: TTF, TrueType outlines"]);
    expect(facts(groups, "Metrics")).toEqual([
      "Units per em: 1000",
      "Bounding box: 0, 0 to 0, 0",
    ]);
    expect(groups.map(({ title }) => title)).not.toContain("Axes");
  });

  it("writes depths with a minus sign, and counts with thousands", () => {
    const info = fontInfo();

    info.metrics.hhea = { ascender: 1984, descender: -494, lineGap: 0 };
    info.metrics.glyphCount = 12480;
    info.metrics.widthClass = 3;

    const groups = describeFace(mergeInfo([info, fontInfo()]));

    expect(facts(groups, "Metrics")).toContain("hhea: 1984 / −494 / 0");
    expect(facts(groups, "Contents")).toContain("Glyphs: 12,480");
    expect(facts(groups, "Widths and classes")).toContain(
      "Width class: 3, condensed",
    );
    expect(facts(groups, "Names")).toContain(
      "Format: TTF, TrueType outlines, 2 files",
    );
  });

  it("sums a font up for a header", async () => {
    expect(summarize(await variable())).toBe("TTF, variable");
    expect(summarize(mergeInfo([fontInfo()]))).toBe("TTF, static");
  });
});

describe("alignFacts", () => {
  it("puts two fonts' facts on one row per label", () => {
    const a: FactGroup[] = [
      {
        title: "Metrics",
        facts: [
          { label: "Units per em", value: "1000" },
          { label: "Cap height", value: "700" },
        ],
      },
    ];
    const b: FactGroup[] = [
      { title: "Metrics", facts: [{ label: "Units per em", value: "2048" }] },
      { title: "Axes", facts: [{ label: "wght", value: "100 to 900" }] },
    ];

    const tables = alignFacts([a, b]);

    expect(tables.map(({ title }) => title)).toEqual(["Metrics", "Axes"]);
    expect(
      tables[0].rows.map(({ label, cells }) => [
        label,
        ...cells.map((cell) => cell?.value),
      ]),
    ).toEqual([
      ["Units per em", "1000", "2048"],
      ["Cap height", "700", undefined],
    ]);
    expect(tables[1].rows[0].cells.map((cell) => cell?.value)).toEqual([
      undefined,
      "100 to 900",
    ]);
  });
});

describe("instances", () => {
  it("names each instance and maps its coordinates to the axes", async () => {
    expect(instancesOf(await variable())).toEqual([
      { name: "Thin", coordinates: { wght: 100, opsz: 14 } },
      { name: "Black Display", coordinates: { wght: 900, opsz: 62.5 } },
    ]);
  });

  it("tells unnamed and same-named instances apart", () => {
    const info = fontInfo({
      axes: [
        { tag: "wght", name: null, min: 1, default: 4, max: 9, hidden: false },
      ],
      instances: [
        { name: "Bold", postscriptName: null, coordinates: [7] },
        { name: null, postscriptName: null, coordinates: [8] },
        { name: "Bold", postscriptName: null, coordinates: [9] },
      ],
    });

    expect(instancesOf(mergeInfo([info])).map(({ name }) => name)).toEqual([
      "Bold",
      "Instance 2",
      "Bold (3)",
    ]);
  });

  it("finds the instance the axis values sit on", async () => {
    const instances = instancesOf(await variable());

    expect(instanceAt(instances, { wght: 900, opsz: 62.5 })?.name).toBe(
      "Black Display",
    );
    expect(instanceAt(instances, { wght: 900, opsz: 14 })).toBeUndefined();

    // An axis without a knob doesn't stand in the way
    expect(instanceAt(instances, { wght: 100 })?.name).toBe("Thin");
  });
});
