/**
 * Catalog model: the one family record every font source produces,
 * and the interface a source implements.
 */

import type { Axis } from "../fonts/axes";

/** Broad design class, where the source knows it. */
export type Category = "sans" | "serif" | "mono" | "display" | "handwriting";

export const CATEGORIES: readonly Category[] = [
  "sans",
  "serif",
  "mono",
  "display",
  "handwriting",
];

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
   * `undefined` when the source can't tell (system font collections).
   */
  axes?: Axis[];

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

  /** Ids of the families this one supersedes; see {@link Catalog}. */
  replaces?: string[];

  /** Set by the catalog: the family that supersedes this one. */
  replacedBy?: string;
}

/**
 * An axis as a knob sees it. A real variation axis is continuous; a
 * static family gets stand-ins that only take the values in `stops`.
 */
export interface FontAxis extends Axis {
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
   * CSS `font-family` to draw `text` in, for a row in a list. Returns
   * at once and fetches behind the scenes, as cheaply as the source
   * can; the row repaints when the font arrives, and stays in its
   * fallback font if it never does.
   *
   * @param text - What the row shows; the family's name by default.
   * @param fetch - `false` only names the font: what an earlier call
   *   fetched still shows, nothing new is asked for. For rows that
   *   fly past in a scrolling list.
   */
  preview(family: Family, text?: string, fetch?: boolean): string;

  /**
   * Hear about changes to what {@link FontSource.list} returns.
   *
   * @returns A function that removes the listener again.
   */
  subscribe?(listener: () => void): () => void;
}
