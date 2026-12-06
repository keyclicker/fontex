/**
 * The character view's model: the characters the fonts cover, grouped
 * by Unicode block and cut into the rows of a grid.
 */

import { mergeCoverage } from "../catalog";
import type { Coverage } from "../core";
import type { CharacterFilter } from "./inspect.svelte";
import blocksJson from "./unicode-blocks.json?raw";

// ---------------------------------------------------------------------
// Blocks
// ---------------------------------------------------------------------

/** A Unicode block: a named run of code points. */
export interface Block {
  first: number;
  last: number;
  name: string;
}

/** `unicode-blocks.json`; `npm run sync:unicode` writes it. */
interface BlocksFile {
  /** The Unicode version it lists. */
  version: string;
  blocks: [first: number, last: number, name: string][];
}

/** Every Unicode block, ascending. */
export const BLOCKS: readonly Block[] = (
  JSON.parse(blocksJson) as BlocksFile
).blocks.map(([first, last, name]) => ({ first, last, name }));

// Where the code points outside every block go
const NO_BLOCK = "No block";

/** Index of the block a code point is in; `-1` outside every block. */
function blockIndex(codePoint: number): number {
  let low = 0;
  let high = BLOCKS.length - 1;

  while (low <= high) {
    const middle = (low + high) >> 1;
    const block = BLOCKS[middle];

    if (codePoint < block.first) high = middle - 1;
    else if (codePoint > block.last) low = middle + 1;
    else return middle;
  }

  return -1;
}

// ---------------------------------------------------------------------
// Rows
// ---------------------------------------------------------------------

/** The heading of a block in the grid. */
export interface BlockRow {
  kind: "block";
  key: string;
  name: string;

  /** Characters of the block the grid lists. */
  listed: number;

  /** Of those, the characters each font covers, a count per font. */
  counts: number[];
}

/** One line of characters of the grid. */
export interface CharacterRow {
  kind: "characters";
  key: string;
  codePoints: number[];

  /**
   * Which fonts cover each character: bit `i` of `masks[n]` is set
   * when font `i` has `codePoints[n]`.
   */
  masks: number[];
}

export type GridRow = BlockRow | CharacterRow;

/**
 * Whether a filter keeps a character, by the fonts that have it: bit
 * `i` of `mask` is font `i`. One font keeps everything.
 */
export function keeps(
  filter: CharacterFilter,
  mask: number,
  fonts: number,
): boolean {
  if (fonts < 2) return true;

  const every = mask === (1 << fonts) - 1;

  switch (filter) {
    case "all":
      return true;
    case "common":
      return every;
    case "gaps":
      return !every;
  }
}

/** The code points two coverages share. */
function intersect(a: Coverage, b: Coverage): Coverage {
  const ranges: [number, number][] = [];
  let count = 0;
  let j = 0;

  // Both lists ascend: walk them side by side, keeping the overlaps
  for (const [first, last] of a.ranges) {
    while (j < b.ranges.length && b.ranges[j][1] < first) j++;

    for (let k = j; k < b.ranges.length && b.ranges[k][0] <= last; k++) {
      const from = Math.max(first, b.ranges[k][0]);
      const to = Math.min(last, b.ranges[k][1]);

      ranges.push([from, to]);
      count += to - from + 1;
    }
  }

  return { count, ranges };
}

/**
 * How many characters each filter keeps, for any number of fonts.
 *
 * @example
 * filterCounts([coverage([0x41, 0x43]), coverage([0x42, 0x43])]);
 * // { all: 3, common: 1, gaps: 2 }
 */
export function filterCounts(
  coverages: readonly Coverage[],
): Record<CharacterFilter, number> {
  const all = mergeCoverage(coverages).count;
  const common = coverages.length ? coverages.reduce(intersect).count : 0;

  return { all, common, gaps: all - common };
}

/**
 * Lay the characters of any number of fonts out as grid rows: a heading
 * per Unicode block, then its characters, `columns` to a row.
 *
 * @param coverages - One per font, in order; what each font covers.
 * @param filter - Which characters to keep, by the fonts that have
 *   them; see {@link keeps}.
 *
 * @example
 * characterRows([inter.coverage], 12, "all")[0];
 * // { kind: "block", name: "Basic Latin", counts: [95], … }
 */
export function characterRows(
  coverages: readonly Coverage[],
  columns: number,
  filter: CharacterFilter,
): GridRow[] {
  // Code points come in ascending order: each font's ranges are walked
  // once, never searched
  const cursors = coverages.map(() => 0);

  const maskOf = (codePoint: number): number => {
    let mask = 0;

    coverages.forEach(({ ranges }, i) => {
      while (cursors[i] < ranges.length && ranges[cursors[i]][1] < codePoint) {
        cursors[i]++;
      }

      if (ranges[cursors[i]]?.[0] <= codePoint) mask |= 1 << i;
    });

    return mask;
  };

  const rows: GridRow[] = [];

  let block = -2;
  let heading: BlockRow | undefined;
  let line: CharacterRow | undefined;

  for (const [first, last] of mergeCoverage(coverages).ranges) {
    for (let codePoint = first; codePoint <= last; codePoint++) {
      const mask = maskOf(codePoint);
      if (!keeps(filter, mask, coverages.length)) continue;

      // Past the block's end, or in the gap before the next one
      if (block < 0 || codePoint > BLOCKS[block].last) {
        const next = blockIndex(codePoint);

        if (next !== block || !heading) {
          block = next;
          heading = {
            kind: "block",
            key: `block at ${codePoint}`,
            name: BLOCKS[block]?.name ?? NO_BLOCK,
            listed: 0,
            counts: coverages.map(() => 0),
          };
          line = undefined;

          rows.push(heading);
        }
      }

      if (!line || line.codePoints.length === columns) {
        line = {
          kind: "characters",
          key: `from ${codePoint}`,
          codePoints: [],
          masks: [],
        };

        rows.push(line);
      }

      line.codePoints.push(codePoint);
      line.masks.push(mask);

      heading!.listed++;
      coverages.forEach((_, i) => {
        if (mask & (1 << i)) heading!.counts[i]++;
      });
    }
  }

  return rows;
}

// ---------------------------------------------------------------------
// One character
// ---------------------------------------------------------------------

// General categories, by the property escape that tests for each
const CATEGORIES: readonly [pattern: RegExp, name: string][] = [
  [/\p{Lu}/u, "Uppercase letter"],
  [/\p{Ll}/u, "Lowercase letter"],
  [/\p{Lt}/u, "Titlecase letter"],
  [/\p{Lm}/u, "Modifier letter"],
  [/\p{Lo}/u, "Letter"],
  [/\p{Mn}/u, "Nonspacing mark"],
  [/\p{Mc}/u, "Spacing mark"],
  [/\p{Me}/u, "Enclosing mark"],
  [/\p{Nd}/u, "Digit"],
  [/\p{Nl}/u, "Letter number"],
  [/\p{No}/u, "Number"],
  [/\p{Pc}/u, "Connector punctuation"],
  [/\p{Pd}/u, "Dash"],
  [/\p{Ps}/u, "Opening bracket"],
  [/\p{Pe}/u, "Closing bracket"],
  [/\p{Pi}/u, "Opening quote"],
  [/\p{Pf}/u, "Closing quote"],
  [/\p{Po}/u, "Punctuation"],
  [/\p{Sm}/u, "Math symbol"],
  [/\p{Sc}/u, "Currency symbol"],
  [/\p{Sk}/u, "Modifier symbol"],
  [/\p{So}/u, "Symbol"],
  [/\p{Zs}/u, "Space"],
  [/\p{Zl}|\p{Zp}/u, "Separator"],
  [/\p{Cc}/u, "Control"],
  [/\p{Cf}/u, "Format"],
  [/\p{Co}/u, "Private use"],
];

// A mark needs something to sit on: a no-break space, drawn as nothing
const MARK = /\p{M}/u;
const MARK_BASE = " ";

/** `U+0416`: a code point as Unicode writes it. */
export function codeOf(codePoint: number): string {
  return `U+${hexOf(codePoint)}`;
}

/** `0416`: a code point in hex, four digits or more. */
export function hexOf(codePoint: number): string {
  return codePoint.toString(16).toUpperCase().padStart(4, "0");
}

/** The text that draws a character in a cell of its own. */
export function glyphText(codePoint: number): string {
  const character = String.fromCodePoint(codePoint);

  return MARK.test(character) ? MARK_BASE + character : character;
}

/**
 * What identifies a character without a name table: its code point,
 * its Unicode block and its general category.
 *
 * @example
 * describeCharacter(0x416); // "U+0416, Cyrillic, Uppercase letter"
 */
export function describeCharacter(codePoint: number): string {
  const character = String.fromCodePoint(codePoint);

  const block = BLOCKS[blockIndex(codePoint)]?.name ?? NO_BLOCK;
  const category =
    CATEGORIES.find(([pattern]) => pattern.test(character))?.[1] ??
    "Unassigned";

  return [codeOf(codePoint), block, category].join(", ");
}
