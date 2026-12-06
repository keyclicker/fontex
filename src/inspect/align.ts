/**
 * Alignment of the layers' texts: how the sample is cut into units,
 * where the lines every layer shares end, and what size matching makes
 * of a font size. Arithmetic only; `fit.ts` applies it to the stage.
 */

import type { Metrics } from "../core";

// ---------------------------------------------------------------------
// Model
// ---------------------------------------------------------------------

/**
 * How the layers' texts are laid against each other.
 *
 * - `natural`: each layer flows and wraps on its own.
 * - `lines`: a line holds the same words in every layer, spaced as
 *   each font spaces them.
 * - `words`: a word starts at the same place in every layer.
 * - `letters`: a character sits in the same slot in every layer.
 */
export type AlignMode = "natural" | "lines" | "words" | "letters";

/** A mode that lays the layers out together. */
export type SharedAlign = Exclude<AlignMode, "natural">;

/** The height size matching makes equal in every layer. */
export type SizeMatch = "off" | "x-height" | "cap-height";

/** A piece of the sample that is placed as one. */
export interface Unit {
  /**
   * Index of its text in {@link Cut.texts}. Units of one text are
   * shaped alone, so they measure alike wherever they stand.
   */
  text: number;
  /** Starts a word: a line may end before it. */
  head: boolean;
}

/** The sample, cut for one mode. */
export interface Cut {
  mode: SharedAlign;
  /** Every distinct text a unit has, once. */
  texts: string[];
  /** One list of units per line of the sample; never an empty list. */
  paragraphs: Unit[][];
  /** Characters at the end of the sample that were left out. */
  dropped: number;
}

/** Where the shared lines fall; one flag per unit, in sample order. */
export interface Lines {
  /** The unit is the last of its line. */
  ends: boolean[];
  /** The unit is wider than a line, and wraps alone on its own. */
  long: boolean[];
}

/**
 * The most units a mode lays out. In Words and Letters a unit is an
 * element in every layer, and past these a knob drag over the most
 * layers there can be drops frames: the sample is cut at the last word
 * that fits. Lines draws a paragraph as one run of text, and takes it
 * all.
 */
export const UNIT_LIMIT: Record<SharedAlign, number> = {
  lines: Infinity,
  words: 240,
  letters: 300,
};

// ---------------------------------------------------------------------
// Units
// ---------------------------------------------------------------------

// A word with the white space after it, or white space with no word
const WORD = /\S+\s*|\s+/g;

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** What a user counts as characters: `é` and `👩‍🚀` are one each. */
function charactersOf(text: string): string[] {
  return Array.from(graphemes.segment(text), ({ segment }) => segment);
}

/**
 * Cut the sample into the units of a mode.
 *
 * Lines and Words take whole words, each with the white space after
 * it. Letters takes one unit per character, combining marks and emoji
 * sequences kept whole. A mode stops at its {@link UNIT_LIMIT}.
 *
 * @example
 * cut("to be or to", "words");
 * // texts: ["to ", "be ", "or ", "to"], one paragraph of four units
 */
export function cut(text: string, mode: SharedAlign): Cut {
  const texts: string[] = [];
  const known = new Map<string, number>();

  /** The unit of a text, which joins `texts` when it is new. */
  const unit = (text: string, head: boolean): Unit => {
    if (!known.has(text)) known.set(text, texts.push(text) - 1);

    return { text: known.get(text)!, head };
  };

  const paragraphs: Unit[][] = [];

  // Units still to place, and whether a word was turned away
  const limit = UNIT_LIMIT[mode];
  let room = limit;
  let closed = false;
  let dropped = 0;

  for (const line of text.split(/\r?\n/)) {
    const units: Unit[] = [];

    for (const word of line.match(WORD) ?? []) {
      const parts = mode === "letters" ? charactersOf(word) : [word];

      // A word that doesn't fit ends the cut; the very first is cut short
      closed ||= parts.length > room && room < limit;

      const kept: string[] = closed ? [] : parts.slice(0, room);

      closed ||= kept.length < parts.length;
      room -= kept.length;

      units.push(...kept.map((part, i) => unit(part, i === 0)));

      if (closed) dropped += charactersOf(word).length - kept.length;
    }

    // An empty line still holds a place: one unit with no text
    if (!units.length && !closed) units.push(unit("", true));
    if (units.length) paragraphs.push(units);
  }

  return { mode, texts, paragraphs, dropped };
}

// ---------------------------------------------------------------------
// Lines
// ---------------------------------------------------------------------

/**
 * Break the sample into lines that every layer shares: a line ends
 * where the next word would overflow it in any of them.
 *
 * A word too wide for a line is placed unit by unit; a single unit
 * too wide is `long`, and takes lines of its own.
 *
 * @param paragraphs - The units, as {@link cut} returns them.
 * @param widths - One list per layer: the width of each of
 *   {@link Cut.texts} in its font, in CSS px.
 * @param room - Width of a line.
 * @param slots - A unit takes the widest of its widths in every layer
 *   (Words, Letters). Without, each layer packs its own widths
 *   (Lines).
 */
export function breakLines(
  paragraphs: readonly (readonly Unit[])[],
  widths: readonly ArrayLike<number>[],
  room: number,
  slots: boolean,
): Lines {
  const ends: boolean[] = [];
  const long: boolean[] = [];

  /** What a unit adds to a line of each layer. */
  const added = ({ text }: Unit): number[] => {
    const own = widths.map((layer) => layer[text]);
    const slot = Math.max(...own);

    return slots ? own.map(() => slot) : own;
  };

  // Width of the line being filled, in each layer; `open` once it holds
  // a unit
  let used = widths.map(() => 0);
  let open = false;

  const fits = (more: readonly number[]): boolean =>
    used.every((width, i) => width + more[i] <= room);

  /** End the line before unit `i`, if one is being filled. */
  const wrap = (i: number): void => {
    if (open) ends[i - 1] = true;

    used = used.map(() => 0);
    open = false;
  };

  const place = (more: readonly number[]): void => {
    used = used.map((width, i) => width + more[i]);
    open = true;
  };

  let first = 0;

  for (const units of paragraphs) {
    const last = first + units.length;

    for (let i = first; i < last;) {
      // The word: this unit, and the ones after it that start none
      let next = i + 1;
      while (next < last && !units[next - first].head) next++;

      let word = widths.map(() => 0);

      for (let unit = i; unit < next; unit++) {
        const more = added(units[unit - first]);

        word = word.map((width, n) => width + more[n]);
      }

      if (!fits(word)) wrap(i);

      if (fits(word)) {
        place(word);
        i = next;
        continue;
      }

      // Wider than a whole line: break it wherever it has to
      for (; i < next; i++) {
        const more = added(units[i - first]);

        if (!fits(more)) wrap(i);

        if (fits(more)) {
          place(more);
        } else {
          long[i] = true;
          ends[i] = true;
        }
      }
    }

    // A paragraph ends its last line
    ends[last - 1] = true;
    wrap(last);

    first = last;
  }

  return { ends, long };
}

/**
 * The text of each paragraph with its lines broken: what Lines draws,
 * one run per paragraph. Every line ends in a line feed, the last
 * too: it is what makes an empty paragraph a line.
 *
 * @param ends - Per unit, in sample order: the last of its line.
 */
export function brokenText(
  { texts, paragraphs }: Cut,
  ends: readonly boolean[],
): string[] {
  let first = 0;

  return paragraphs.map((units) => {
    const parts = units.map(
      ({ text }, i) => texts[text] + (ends[first + i] ? "\n" : ""),
    );

    first += units.length;

    return parts.join("");
  });
}

// ---------------------------------------------------------------------
// Size matching
// ---------------------------------------------------------------------

/** The metrics size matching reads. */
export type HeightMetrics = Pick<
  Metrics,
  "unitsPerEm" | "xHeight" | "capHeight"
>;

/**
 * The height a font is matched by, as a share of its em; `undefined`
 * when the font doesn't state one.
 */
export function matchHeight(
  metrics: HeightMetrics,
  match: Exclude<SizeMatch, "off">,
): number | undefined {
  const height = match === "x-height" ? metrics.xHeight : metrics.capHeight;

  if (!height || height < 0 || !metrics.unitsPerEm) return undefined;

  return height / metrics.unitsPerEm;
}

/**
 * The font size at which a font stands as tall as a reference font
 * does at `size`, to a hundredth of a pixel.
 *
 * @param size - Font size of the reference, in CSS px.
 * @returns `undefined` when either font doesn't state the height.
 *
 * @example
 * // x-height 1118 of 2048 against 500 of 1000
 * matchedSize(28, inter, literata, "x-height"); // 30.57
 */
export function matchedSize(
  size: number,
  reference: HeightMetrics,
  own: HeightMetrics,
  match: Exclude<SizeMatch, "off">,
): number | undefined {
  const target = matchHeight(reference, match);
  const height = matchHeight(own, match);

  if (target === undefined || height === undefined) return undefined;

  return Math.round(((size * target) / height) * 100) / 100;
}
