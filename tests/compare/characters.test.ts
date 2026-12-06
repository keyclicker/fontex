import { describe, expect, it } from "vitest";

import {
  BLOCKS,
  characterRows,
  codeOf,
  describeCharacter,
  filterCounts,
  glyphText,
  type GridRow,
  hexOf,
  keeps,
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
      ? `# ${row.name} ${row.listed}`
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

    expect(sketch(rows)).toEqual(["# Basic Latin 4", "ABCD"]);
    expect(rows[0]).toMatchObject({ counts: [3, 3] });
    expect(rows[1]).toMatchObject({ masks: [0b01, 0b11, 0b11, 0b10] });
  });

  describe("by the fonts that have a character", () => {
    // A: A B C and А; B: B C D
    const pair = [
      coverage([0x41, 0x43], [0x410, 0x410]),
      coverage([0x42, 0x44]),
    ];

    it("keeps those both fonts have", () => {
      expect(sketch(characterRows(pair, 8, "both"))).toEqual([
        "# Basic Latin 2",
        "BC",
      ]);
    });

    it("keeps those only A has, then those only B has", () => {
      expect(sketch(characterRows(pair, 8, "only-a"))).toEqual([
        "# Basic Latin 1",
        "A",
        "# Cyrillic 1",
        "А",
      ]);

      expect(sketch(characterRows(pair, 8, "only-b"))).toEqual([
        "# Basic Latin 1",
        "D",
      ]);
    });

    it("counts, per font, only the characters a heading lists", () => {
      const [heading] = characterRows(pair, 8, "only-a");

      expect(heading).toMatchObject({ listed: 1, counts: [1, 0] });
    });

    it("lists nothing when no character passes", () => {
      const same = [coverage([0x41, 0x43]), coverage([0x41, 0x43])];

      expect(characterRows(same, 8, "only-a")).toEqual([]);
      expect(characterRows(same, 8, "only-b")).toEqual([]);
    });

    it("lets one font through whatever the filter", () => {
      const rows = characterRows([coverage([0x41, 0x42])], 8, "only-b");

      expect(sketch(rows)).toEqual(["# Basic Latin 2", "AB"]);
    });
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

describe("keeps", () => {
  it("sorts two fonts' characters by who has them", () => {
    expect(keeps("all", 0b01, 2)).toBe(true);
    expect(keeps("both", 0b11, 2)).toBe(true);
    expect(keeps("both", 0b10, 2)).toBe(false);
    expect(keeps("only-a", 0b01, 2)).toBe(true);
    expect(keeps("only-a", 0b11, 2)).toBe(false);
    expect(keeps("only-b", 0b10, 2)).toBe(true);
    expect(keeps("only-b", 0b01, 2)).toBe(false);
  });
});

describe("filterCounts", () => {
  it("counts what each filter keeps", () => {
    const counts = filterCounts(
      coverage([0x41, 0x43], [0x410, 0x410]),
      coverage([0x42, 0x44]),
    );

    expect(counts).toEqual({ all: 5, both: 2, "only-a": 2, "only-b": 1 });
  });

  it("sums overlaps across ranges that cut each other", () => {
    // A: 0-9, 20-29; B: 5-24, 28-40
    const counts = filterCounts(
      coverage([0, 9], [20, 29]),
      coverage([5, 24], [28, 40]),
    );

    // Shared: 5-9, 20-24, 28-29
    expect(counts.both).toBe(12);
    expect(counts.all).toBe(20 + 33 - 12);
  });

  it("agrees with the rows on a large pair", () => {
    const a = coverage([0x20, 0x24f], [0x4e00, 0x9fff]);
    const b = coverage([0x20, 0x7e], [0x400, 0x4ff], [0x9000, 0xa000]);
    const counts = filterCounts(a, b);

    for (const filter of ["all", "both", "only-a", "only-b"] as const) {
      const listed = characterRows([a, b], 32, filter).reduce(
        (sum, row) => sum + (row.kind === "block" ? row.listed : 0),
        0,
      );

      expect(listed, filter).toBe(counts[filter]);
    }
  });

  it("is all zeros for two empty fonts", () => {
    expect(filterCounts(coverage(), coverage())).toEqual({
      all: 0,
      both: 0,
      "only-a": 0,
      "only-b": 0,
    });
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
