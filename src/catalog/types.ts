/**
 * Catalog model: the one family record every font source produces,
 * and the interface a source implements.
 */

import type { Axis, FontInfo } from "../core";
import type { FontState } from "./marks";

export const CATEGORIES = [
  "sans",
  "serif",
  "mono",
  "display",
  "handwriting",
] as const;

/** What a source files a family under, where it does. */
export type Category = (typeof CATEGORIES)[number];

/**
 * A variation axis as a listing knows it: its range, without the
 * names only the font file has.
 */
export type AxisRange = Pick<Axis, "tag" | "min" | "default" | "max">;

/** One font family in the library, whatever its origin. */
export interface Family {
  /**
   * `<source>:<slug>`. Stable across sessions: ratings, notes and list
   * membership hang off it.
   */
  id: string;

  /** Id of the {@link FontSource} that listed it. */
  source: string;
  name: string;
  category?: Category;

  /**
   * Variation axes, in `fvar` order. `[]` for a static family;
   * `undefined` when the source can't tell (an unreadable system
   * font).
   */
  axes?: AxisRange[];

  /**
   * Upright weights, ascending: the static faces, or the named
   * instances of a variable family.
   */
  weights: number[];

  /** Weights that come in italic; empty when there is no italic. */
  italics: number[];

  designers?: string[];

  /** SPDX licence id, e.g. `OFL-1.1`. */
  license?: string;

  /** Script subsets, in the source's own naming. */
  subsets?: string[];

  /** Rank at the source: lower is more used. Approximate, with ties. */
  popularity?: number;

  /** Set by the catalog: its record in fontex-db; see {@link FontDb}. */
  record?: string;

  /** Set by the catalog: its class there, once it is settled. */
  class?: string;

  /** Set by the catalog: what its record says, if it has one. */
  monospaced?: boolean;

  /** Set by the catalog: it draws symbols, not letters. */
  symbols?: boolean;

  /** Ids of the families this one supersedes; see {@link Catalog}. */
  replaces?: string[];

  /** Set by the catalog: the family that supersedes this one. */
  replacedBy?: string;
}

/**
 * An axis as a knob sees it. A real variation axis is continuous; a
 * static family gets stand-ins that only take the values in `stops`.
 */
export interface FontAxis extends AxisRange {
  /**
   * The only values the knob may take: the family's static weights on
   * `wght`, upright and italic on `ital`. Absent on a variation axis.
   */
  stops?: number[];
}

/**
 * A family the page can render.
 *
 * Render it with {@link fontCss}, which knows which axes are CSS
 * properties and which are variation settings.
 */
export interface LoadedFont {
  /** The {@link Family.id} it was loaded from. */
  id: string;
  label: string;

  /** CSS `font-family` its faces are registered under. */
  family: string;

  /** Its knobs; see {@link knobAxes}. */
  axes: FontAxis[];
}

/**
 * One face of a family: what tells its font files apart. Get it from
 * {@link faceStyle}.
 */
export interface FaceStyle {
  italic: boolean;

  /**
   * Weight of a static face. Absent when weight is an axis, or the
   * family has one weight: one file covers them all.
   */
  weight?: number;
}

/**
 * A style to draw a family's text in: a real weight and slant of the
 * family, from {@link drawnStyle}. Never synthesized.
 */
export interface PreviewStyle {
  weight: number;
  italic: boolean;
}

/**
 * A face of a family, described from the files that make it up: one
 * file, or the script subsets a web font is split into.
 *
 * Features and coverage are those of every file read. The glyph count
 * is their sum, so a glyph two subsets share counts twice. The rest
 * is the first file's.
 */
export interface FaceInfo extends FontInfo {
  /** Files read. */
  files: number;

  /**
   * Files of the face that were not read: subsets for scripts no text
   * has needed yet. What they hold is missing here.
   */
  unread: number;
}

/**
 * What a list row draws with, as its source sees it.
 *
 * `ready` says the source has registered every face the text needs;
 * whether the page has fetched them is the page's to say, see
 * {@link pageState}. `loading`: some are still being asked for, or
 * wait for the row to hold still. `failed`: they couldn't be had.
 */
export interface PreviewFont {
  /** CSS `font-family`; `""` when there is nothing to draw with. */
  family: string;
  state: FontState;
}

/**
 * Whether a source can list fonts right now.
 *
 * - `ready`: {@link FontSource.list} returns its families.
 * - `needs-permission`: call {@link FontSource.connect} from a click.
 * - `denied`: the user blocked it; only browser settings undo that.
 * - `unavailable`: this browser or context doesn't have it.
 */
export type SourceStatus =
  "ready" | "needs-permission" | "denied" | "unavailable";

/**
 * A place fonts come from. The catalog only talks to this interface,
 * so a new origin (Adobe Fonts, the desktop backend) is a new class
 * and one line where the catalog is built.
 */
export interface FontSource {
  /** Prefix of every family id it lists, e.g. `google`. */
  readonly id: string;

  /** Name for the UI, e.g. `Google Fonts`. */
  readonly label: string;

  /** Never throws: an unusable source says so here. */
  status(): Promise<SourceStatus>;

  /**
   * Ask the user for access. Call it from a click handler: browsers
   * only prompt on a user gesture. Sources that need no access omit
   * it.
   */
  connect?(): Promise<SourceStatus>;

  /** Its families; `[]` unless the status is `ready`. */
  list(): Promise<Family[]>;

  /**
   * Make one of its families renderable. Safe to repeat: a family
   * loaded twice registers its faces once.
   *
   * It stays renderable while a view claims it; see
   * {@link FontMemory.claim}. Unclaimed, it is released once it hasn't
   * been needed for a while, and has to be loaded again.
   *
   * @throws If the font can't be fetched or the browser rejects it.
   */
  load(family: Family): Promise<LoadedFont>;

  /**
   * The font to draw `text` in, for a row in a list. Returns at once
   * and fetches behind the scenes, as cheaply as the source can; the
   * row asks again when the page's fonts change.
   *
   * @param text - What the row shows; the family's name by default.
   * @param fetch - `false` only names the font: what an earlier call
   *   fetched still shows, nothing new is asked for. For rows that
   *   fly past in a scrolling list.
   * @param style - A style the family has; see {@link drawnStyle}.
   *   Its regular by default. A source that fetches per style asks
   *   for this one; the others have every style at hand.
   */
  preview(
    family: Family,
    text?: string,
    fetch?: boolean,
    style?: PreviewStyle,
  ): PreviewFont;

  /**
   * Describe one face of a family from its font files; see
   * {@link Catalog.info}, which remembers the answer.
   *
   * @param whole - Also fetch the files that aren't at hand. Without
   *   it nothing is downloaded for a family that is loaded.
   * @throws If the files can't be had or read.
   */
  info(family: Family, style: FaceStyle, whole: boolean): Promise<FaceInfo>;

  /**
   * Hear about changes to what {@link FontSource.list} returns.
   *
   * @returns A function that removes the listener again.
   */
  subscribe?(listener: () => void): () => void;
}
