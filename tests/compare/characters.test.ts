import { describe, expect, it } from "vitest";

import {
  BLOCKS,
  characterRows,
  codeOf,
  describeCharacter,
  glyphText,
  type GridRow,
  hexOf,
} from "../../src/compare/characters";
import type { Coverage } from "../../src/core";

/** A coverage over the given ranges. */
function coverage(...ranges: [number, number][]): Coverage {
  const count = ranges.reduce((sum, [a, b]) => sum + b - a + 1, 0);

  return { count, ranges };
}

/** Rows as text: `# Name 3` for a heading, the characters otherwise. */
function sketch(rows: GridRow[]): string[] {
  return rows.map((row) =>
    row.kind === "block"
      ? `# ${row.name} ${row.counts.join("/")}`
      : String.fromCodePoint(...row.codePoints),
  );
}

describe("BLOCKS", () => {
  it("lists the Unicode blocks in ascending order, without overlap", () => {
    expect(BLOCKS.length).toBeGreaterThan(300);
    expect(BLOCKS[0]).toEqual({ first: 0, last: 0x7f, name: "Basic Latin" });

    for (let i = 1; i < BLOCKS.length; i++) {
      expect(BLOCKS[i].first).toBeGreaterThan(BLOCKS[i - 1].last);
    }
  });
});

describe("characterRows", () => {
  it("heads each block and cuts its characters into rows", () => {
    const rows = characterRows(
      [coverage([0x41, 0x45], [0x410, 0x411])],
      3,
      "all",
    );

    expect(sketch(rows)).toEqual([
      "# Basic Latin 5",
      "ABC",
      "DE",
      "# Cyrillic 2",
      "АБ",
    ]);
  });

  it("splits a range that runs across two blocks", () => {
    const rows = characterRows([coverage([0x7e, 0xa1])], 40, "all");

    expect(sketch(rows).filter((line) => line.startsWith("#"))).toEqual([
      "# Basic Latin 2",
      "# Latin-1 Supplement 34",
    ]);
  });

  it("lists what either font covers, and marks who has what", () => {
    const rows = characterRows(
      [coverage([0x41, 0x43]), coverage([0x42, 0x44])],
      8,
      "all",
    );

    expect(sketch(rows)).toEqual(["# Basic Latin 3/3", "ABCD"]);
    expect(rows[1]).toMatchObject({ masks: [0b01, 0b11, 0b11, 0b10] });
  });

  it("keeps only the characters one font lacks", () => {
    const rows = characterRows(
      [coverage([0x41, 0x43], [0x410, 0x410]), coverage([0x42, 0x44])],
      8,
      "different",
    );

    expect(sketch(rows)).toEqual([
      "# Basic Latin 1/1",
      "AD",
      "# Cyrillic 1/0",
      "А",
    ]);

    const same = [coverage([0x41, 0x43]), coverage([0x41, 0x43])];
    expect(characterRows(same, 8, "different")).toEqual([]);
  });

  it("gives every row a key of its own", () => {
    const rows = characterRows(
      [coverage([0x20, 0x24f], [0xe000, 0xe010])],
      16,
      "all",
    );
    const keys = rows.map((row) => row.key);

    expect(new Set(keys).size).toBe(keys.length);
  });

  it("lays out a font of tens of thousands of characters", () => {
    // The CJK ideographs, Hangul and a private use plane
    const large = coverage(
      [0x4e00, 0x9fff],
      [0xac00, 0xd7a3],
      [0xf0000, 0xf3fff],
    );

    const started = performance.now();
    const rows = characterRows([large, large], 20, "all");
    const took = performance.now() - started;

    const characters = rows.reduce(
      (sum, row) =>
        sum + (row.kind === "characters" ? row.codePoints.length : 0),
      0,
    );

    expect(characters).toBe(large.count);
    expect(took).toBeLessThan(250);
  });

  it("is empty for a font that covers nothing", () => {
    expect(characterRows([coverage()], 12, "all")).toEqual([]);
  });
});

describe("one character", () => {
  it("writes code points the Unicode way", () => {
    expect(codeOf(0x41)).toBe("U+0041");
    expect(hexOf(0x1f600)).toBe("1F600");
  });

  it("identifies a character by code point, block and category", () => {
    expect(describeCharacter(0x416)).toBe("U+0416, Cyrillic, Uppercase letter");
    expect(describeCharacter(0x35)).toBe("U+0035, Basic Latin, Digit");
    expect(describeCharacter(0x20ac)).toBe(
      "U+20AC, Currency Symbols, Currency symbol",
    );
    expect(describeCharacter(0xe000)).toBe(
      "U+E000, Private Use Area, Private use",
    );
  });

  it("gives a combining mark something to sit on", () => {
    expect(glyphText(0x41)).toBe("A");
    expect(glyphText(0x301)).toBe(" ́");
  });
});
