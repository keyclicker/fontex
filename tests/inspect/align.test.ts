import { describe, expect, it } from "vitest";

import {
  breakLines,
  brokenText,
  type Cut,
  cut,
  type HeightMetrics,
  matchedSize,
  matchHeight,
  type SharedAlign,
  UNIT_LIMIT,
} from "../../src/inspect/align";

/** The texts of a cut's units, paragraph by paragraph. */
function sketch({ texts, paragraphs }: Cut): string[][] {
  return paragraphs.map((units) => units.map(({ text }) => texts[text]));
}

/** `n` words, each `word` and a space. */
function words(n: number, word = "word"): string {
  return Array.from({ length: n }, () => word).join(" ");
}

/**
 * Break a sample whose every character is 10px wide in A and
 * `widthB` in B, into lines of `room` px.
 *
 * @returns The lines, paragraph by paragraph, and the long units.
 */
function broken(
  text: string,
  mode: SharedAlign,
  room: number,
  widthB = 10,
): { lines: string[][]; long: string[] } {
  const sample = cut(text, mode);

  const a = sample.texts.map((unit) => unit.length * 10);
  const b = sample.texts.map((unit) => unit.length * widthB);

  const { ends, long } = breakLines(
    sample.paragraphs,
    [a, b],
    room,
    mode !== "lines",
  );

  const units = sample.paragraphs.flat();

  return {
    // Every line ends in a line feed: the split leaves an empty tail
    lines: brokenText(sample, ends).map((text) => text.split("\n").slice(0, -1)),
    long: units.flatMap(({ text }, i) => (long[i] ? [sample.texts[text]] : [])),
  };
}

// ---------------------------------------------------------------------
// Units
// ---------------------------------------------------------------------

describe("cut", () => {
  it("takes words with the white space after them", () => {
    expect(sketch(cut("to be,  or not", "words"))).toEqual([
      ["to ", "be,  ", "or ", "not"],
    ]);
  });

  it("cuts Lines as it cuts Words", () => {
    const text = "Sphinx of black quartz,\njudge my vow.";

    expect(sketch(cut(text, "lines"))).toEqual(sketch(cut(text, "words")));
  });

  it("keeps a paragraph per line of the sample, empty ones too", () => {
    expect(sketch(cut("one\n\n two\r\nthree", "words"))).toEqual([
      ["one"],
      [""],
      [" ", "two"],
      ["three"],
    ]);
  });

  it("gives an empty sample one empty paragraph", () => {
    expect(sketch(cut("", "letters"))).toEqual([[""]]);
  });

  it("lists every text once, however often it comes", () => {
    const sample = cut("no no\nno no", "words");

    expect(sample.texts).toEqual(["no ", "no"]);
    expect(sample.paragraphs.flat().map(({ text }) => text)).toEqual([
      0, 1, 0, 1,
    ]);
  });

  it("takes one unit per character in Letters", () => {
    const sample = cut("ab c", "letters");

    expect(sketch(sample)).toEqual([["a", "b", " ", "c"]]);
    expect(sample.paragraphs[0].map(({ head }) => head)).toEqual([
      true,
      false,
      false,
      true,
    ]);
  });

  it("keeps a combining mark, a flag and an emoji sequence whole", () => {
    expect(sketch(cut("é🇺🇦👩‍🚀ї", "letters"))).toEqual([
      ["é", "🇺🇦", "👩‍🚀", "ї"],
    ]);
  });

  it("takes all of a long sample in Lines", () => {
    const sample = cut(words(2000), "lines");

    expect(sample.paragraphs[0]).toHaveLength(2000);
    expect(sample.dropped).toBe(0);
  });

  it("stops Words at its limit, and counts what it left out", () => {
    const sample = cut(words(UNIT_LIMIT.words + 2), "words");

    expect(sample.paragraphs.flat()).toHaveLength(UNIT_LIMIT.words);

    // " word" twice, less the space the last kept word took along
    expect(sample.dropped).toBe(2 * "word ".length - 1);
  });

  it("stops Letters at the last word that fits", () => {
    const sample = cut(words(200), "letters");
    const shown = sample.paragraphs.flat().length;

    expect(shown).toBe(UNIT_LIMIT.letters);
    expect(sample.dropped).toBe(words(200).length - shown);

    // The limit is a multiple of "word ": the cut falls between words
    expect(shown % "word ".length).toBe(0);
    expect(sketch(sample)[0].slice(-5).join("")).toBe("word ");
  });

  it("cuts a first word short when it alone is past the limit", () => {
    const sample = cut("x".repeat(UNIT_LIMIT.letters + 10) + " end", "letters");

    expect(sample.paragraphs.flat()).toHaveLength(UNIT_LIMIT.letters);
    expect(sample.dropped).toBe(10 + " end".length);
  });

  it("leaves the paragraphs after the cut out", () => {
    const sample = cut(`${words(UNIT_LIMIT.words)}\n\nmore\n`, "words");

    expect(sample.paragraphs).toHaveLength(2);
    expect(sample.dropped).toBe("more".length);
  });
});

// ---------------------------------------------------------------------
// Lines
// ---------------------------------------------------------------------

describe("breakLines", () => {
  it("ends a line where the next word would overflow", () => {
    // "aaa bbb " is 80px, "ccc" would make it 110
    expect(broken("aaa bbb ccc ddd", "words", 100).lines).toEqual([
      ["aaa bbb ", "ccc ddd"],
    ]);
  });

  it("breaks for the widest layer, in every one", () => {
    // Fits A at 10px a character; B, at 15px, takes a word less
    expect(broken("aaa bbb ccc", "lines", 120).lines).toEqual([["aaa bbb ccc"]]);
    expect(broken("aaa bbb ccc", "lines", 120, 15).lines).toEqual([
      ["aaa bbb ", "ccc"],
    ]);
  });

  it("packs each layer's own widths in Lines, the widest in slots", () => {
    const a = [60, 30];
    const b = [30, 60];

    const units = [
      { text: 0, head: true },
      { text: 1, head: true },
    ];

    // 90px either way as lines; 120px as slots of the wider
    expect(breakLines([units], [a, b], 100, false).ends).toEqual([, true]);
    expect(breakLines([units], [a, b], 100, true).ends).toEqual([true, true]);
  });

  it("breaks for any of three layers", () => {
    const units = [
      { text: 0, head: true },
      { text: 1, head: true },
    ];

    // Two fit in A and B; C's second word overflows
    const fit = [[40, 40], [40, 40], [40, 40]];
    const over = [[40, 40], [40, 40], [40, 70]];

    expect(breakLines([units], fit, 100, false).ends).toEqual([, true]);
    expect(breakLines([units], over, 100, false).ends).toEqual([true, true]);
  });

  it("ends the last line of every paragraph", () => {
    expect(broken("aa\n\nbb cc", "words", 1000).lines).toEqual([
      ["aa"],
      [""],
      ["bb cc"],
    ]);
  });

  it("keeps the letters of a word on one line", () => {
    // Seven letters would fit: the line still ends before "def"
    expect(broken("abc def ghi", "letters", 75).lines).toEqual([
      ["abc ", "def ghi"],
    ]);
  });

  it("breaks a word wider than a line wherever it has to", () => {
    const { lines, long } = broken("ab abcdefg", "letters", 30);

    expect(lines).toEqual([["ab ", "abc", "def", "g"]]);
    expect(long).toEqual([]);
  });

  it("gives a unit wider than a line lines of its own", () => {
    const { lines, long } = broken("ab abcdefg cd", "words", 60);

    expect(lines).toEqual([["ab ", "abcdefg ", "cd"]]);
    expect(long).toEqual(["abcdefg "]);
  });
});

describe("brokenText", () => {
  it("ends every line in a line feed, an empty paragraph's too", () => {
    const sample = cut("aaa bbb\n\nccc", "lines");
    const widths = [40, 30, 0, 30];

    const { ends } = breakLines(sample.paragraphs, [widths, widths], 50, false);

    expect(brokenText(sample, ends)).toEqual(["aaa \nbbb\n", "\n", "ccc\n"]);
  });
});

// ---------------------------------------------------------------------
// Size matching
// ---------------------------------------------------------------------

const INTER: HeightMetrics = { unitsPerEm: 2048, xHeight: 1118, capHeight: 1490 };
const LITERATA: HeightMetrics = { unitsPerEm: 1000, xHeight: 500, capHeight: 700 };
const BARE: HeightMetrics = { unitsPerEm: 1000, xHeight: null, capHeight: 0 };

describe("matchHeight", () => {
  it("reads the height as a share of the em", () => {
    expect(matchHeight(LITERATA, "x-height")).toBe(0.5);
    expect(matchHeight(LITERATA, "cap-height")).toBe(0.7);
  });

  it("has none for a font that doesn't state it", () => {
    expect(matchHeight(BARE, "x-height")).toBeUndefined();
    expect(matchHeight(BARE, "cap-height")).toBeUndefined();
    expect(matchHeight({ ...LITERATA, unitsPerEm: 0 }, "x-height")).toBe(
      undefined,
    );
  });
});

describe("matchedSize", () => {
  it("scales a font until the height equals the reference's", () => {
    const size = matchedSize(28, INTER, LITERATA, "x-height")!;

    expect(size).toBe(30.57);

    // Both x-heights in px, to the hundredth the size is rounded to
    expect(size * 0.5).toBeCloseTo((28 * 1118) / 2048, 2);
  });

  it("goes by the cap height when asked", () => {
    expect(matchedSize(28, INTER, LITERATA, "cap-height")).toBe(29.1);
  });

  it("leaves a font matched against itself at its size", () => {
    expect(matchedSize(41, INTER, INTER, "x-height")).toBe(41);
  });

  it("gives up when either font lacks the height", () => {
    expect(matchedSize(28, INTER, BARE, "x-height")).toBeUndefined();
    expect(matchedSize(28, BARE, INTER, "cap-height")).toBeUndefined();
  });
});
