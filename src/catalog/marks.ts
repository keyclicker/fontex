/**
 * Marks: text set in a family's font is drawn in that font or not at
 * all. Every font stack ends in one of two mark fonts instead of the
 * browser's fallback:
 *
 * - **Pending**, a blank glyph as wide as a letter, while the faces a
 *   text needs are on their way: the text keeps its place, unseen.
 * - **Missing**, a faint dashed box, once they are in: a character the
 *   font doesn't have shows as missing, never in another font.
 *
 * Both map every code point onto one glyph, a few hundred bytes each;
 * `scripts/marks.py` writes them.
 */

import missingUrl from "./marks/missing.woff2?inline";
import pendingUrl from "./marks/pending.woff2?inline";

/**
 * Where text in a font stands:
 *
 * - `loading`: some face it needs is still on its way.
 * - `ready`: every face it needs is on the page.
 * - `failed`: a face it needs couldn't be had.
 */
export type FontState = "loading" | "ready" | "failed";

/** The faces a text is set in: what picks them out of a family. */
export interface FaceQuery {
  /** CSS `font-family`, a single family. */
  family: string;

  /** CSS `font-weight`, e.g. `400`. */
  weight: string;

  /** CSS `font-style`: `normal` or `italic`. */
  style: string;
}

const PENDING = "fontex-pending";
const MISSING = "fontex-missing";

// How long a failed fetch stands before a text asks again
const RETRY_MS = 30_000;

/** Quote a family name for CSS. */
export function quoteFamily(family: string): string {
  return `"${family.replace(/["\\]/g, "\\$&")}"`;
}

/**
 * CSS `font-family` for text in `family`: the family, then the mark
 * its state calls for. While anything is on its way, the characters
 * still coming hold their place blank; once all is in, the ones the
 * font lacks show as missing.
 *
 * @param family - `""`: nothing to draw with, only the mark.
 *
 * @example
 * fontStack("fontex-google-lato", "ready");
 * // '"fontex-google-lato", fontex-missing'
 */
export function fontStack(family: string, state: FontState): string {
  const mark = state === "ready" ? MISSING : PENDING;

  return family ? `${quoteFamily(family)}, ${mark}` : mark;
}

/**
 * Put the marks on the page. Wait for it before anything draws in a
 * family's font: until then the browser's fallback would show.
 */
export async function addMarks(): Promise<void> {
  const marks = [
    new FontFace(PENDING, `url(${pendingUrl})`, { display: "block" }),
    new FontFace(MISSING, `url(${missingUrl})`, { display: "block" }),
  ];

  await Promise.all(marks.map((mark) => mark.load()));

  for (const mark of marks) document.fonts.add(mark);
}

/** Font shorthand + text → the fetch it started, while unsettled. */
const fetches = new Map<string, { state: FontState; at: number }>();

/**
 * Whether the page holds every face of `font` that `text` needs, as
 * {@link FontState}. Faces registered but not fetched yet are asked
 * for, once: `settled` runs when that fetch ends, either way.
 *
 * Only the page is asked: a face nobody has registered yet is no
 * face, so `ready` here means "nothing more to wait for" only once
 * the source has registered all it will.
 *
 * @example
 * pageState({ family: "fontex-google-lato", weight: "400",
 *   style: "normal" }, "Привіт", repaint); // "loading"
 */
export function pageState(
  font: FaceQuery,
  text: string,
  settled: () => void,
): FontState {
  const shorthand =
    `${font.style} ${font.weight} 16px ${quoteFamily(font.family)}`;

  if (document.fonts.check(shorthand, text)) return "ready";

  const key = `${shorthand}|${text}`;
  const known = fetches.get(key);

  if (known && (known.state === "loading" || !expired(known.at))) {
    return known.state;
  }

  const entry = { state: "loading" as FontState, at: Date.now() };
  fetches.set(key, entry);

  document.fonts.load(shorthand, text).then(
    () => fetches.delete(key),
    () => Object.assign(entry, { state: "failed", at: Date.now() }),
  ).finally(settled);

  return "loading";
}

/**
 * Whether a failure noted at `at` has stood long enough to try again.
 * Sources that fetch use the same wait.
 */
export function expired(at: number): boolean {
  return Date.now() - at >= RETRY_MS;
}
