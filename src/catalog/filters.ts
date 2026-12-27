/**
 * Filters: the ways a query narrows the library, each a test and the
 * values a family is counted under. Search and the counts beside the
 * filters share them, so a count always says what a click would show.
 */

import { namedWeights } from "./style";
import type { Category, Family } from "./types";
import type { Rating, RatingRange } from "./userdata";

// ---------------------------------------------------------------------
// Model
// ---------------------------------------------------------------------

/**
 * Weights a family has to have. Each field narrows; a variable family
 * has every weight of its `wght` range.
 */
export interface WeightNeed {
  /** A real weight this light or lighter, e.g. 300 for a light. */
  lightest?: number;

  /** A real weight this bold or bolder, e.g. 900 for a black. */
  boldest?: number;

  /**
   * At least this many weights. A variable family counts the
   * hundreds its range covers.
   */
  count?: number;
}

/** What a query may narrow by. Every field is optional. */
export interface Filters {
  /** Source ids to keep, e.g. `["google", "system"]`. */
  sources?: string[];

  /**
   * Any of these classes of fontex-db, by id. A value of
   * {@link UNCLASSED}, or {@link UNKNOWN} past those, stands for
   * families without one.
   */
  classes?: string[];

  /**
   * `true`: families with at least one variation axis. `false`:
   * static ones.
   */
  variable?: boolean;

  /** `true`: families with italics. `false`: without. */
  italic?: boolean;

  /** `true`: families whose characters are all one width. */
  monospace?: boolean;

  weights?: WeightNeed;

  /** Every one of these variation axes, by tag, e.g. `["opsz"]`. */
  axes?: string[];

  /** Every one of these scripts; see {@link scriptsOf}. */
  scripts?: string[];

  /** Only fonts the user rated within this range; 0 is unrated. */
  rating?: RatingRange;

  /** Only fonts on the user list with this id. */
  list?: string;
}

/** The name of one filter, as {@link Filters} spells it. */
export type FilterId = keyof Filters;

export const FILTER_IDS = [
  "sources",
  "classes",
  "variable",
  "italic",
  "monospace",
  "weights",
  "axes",
  "scripts",
  "rating",
  "list",
] as const satisfies readonly FilterId[];

/**
 * A family counts under this value of a filter when its source
 * doesn't say: system fonts list no scripts, for one. Such a family
 * fails the filter whenever it is set. Classes are the exception: there
 * it is a choice like the others, so that no family is out of reach.
 */
export const UNKNOWN = "?";

/**
 * What families without a class are filed under in the class filter:
 * their category, where that narrows anything. It is no class, and
 * never the id of one.
 */
export const UNCLASSED = {
  serif: "?serif",
  sans: "?sans",
  display: "?display",
} as const satisfies Partial<Record<Category, string>>;

/**
 * How many families each value of each filter would show, the other
 * filters as they are.
 *
 * @example
 * facets.counts.classes.get("didone"); // didones among the rest
 * facets.counts.scripts.get(UNKNOWN); // families that list no scripts
 */
export interface Facets {
  /** Families every filter lets through: the result's length. */
  total: number;
  counts: Record<FilterId, Map<string, number>>;
}

// ---------------------------------------------------------------------
// What a family has
// ---------------------------------------------------------------------

/**
 * A family's weights: lightest, boldest and how many. `undefined`
 * when its source lists no styles, as for a font file of the user's.
 */
export function weightRange(
  family: Family,
): { min: number; max: number; count: number } | undefined {
  const axis = family.axes?.find(({ tag }) => tag === "wght");

  if (axis) {
    const count = namedWeights([axis]).length;

    return { min: axis.min, max: axis.max, count };
  }

  const weights = new Set([...family.weights, ...family.italics]);
  if (weights.size === 0) return undefined;

  return {
    min: Math.min(...weights),
    max: Math.max(...weights),
    count: weights.size,
  };
}

/**
 * The scripts a family supports: its source's subsets, without the
 * `-ext` ones that only extend a script. `undefined` when the source
 * doesn't say; only Google Fonts does.
 *
 * @example
 * scriptsOf(roboto); // ["cyrillic", "greek", "latin", "vietnamese"]
 */
export function scriptsOf(family: Family): string[] | undefined {
  return family.subsets?.filter((subset) => !subset.endsWith("-ext"));
}

/**
 * The one choice of the class filter a family is under: its class, or
 * what {@link UNCLASSED} has for its category. A symbol font's category
 * says nothing about it: those are {@link UNKNOWN}, like the rest.
 */
function classChoice(family: Family): string {
  const { category, symbols } = family;

  if (family.class) return family.class;
  if (!category || symbols) return UNKNOWN;

  const filed: Partial<Record<Category, string>> = UNCLASSED;

  return filed[category] ?? UNKNOWN;
}

/**
 * Whether a family is monospaced: as fontex-db measured it, else by
 * its category. `undefined` when neither says.
 */
function isMonospace({ monospaced, category }: Family): boolean | undefined {
  return monospaced ?? (category ? category === "mono" : undefined);
}

/** The variation axes of a family that vary; `undefined` if unknown. */
function axisTags(family: Family): string[] | undefined {
  return family.axes
    ?.filter(({ min, max }) => min < max)
    .map(({ tag }) => tag);
}

// ---------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------

/** One filter: whether a family passes, and what it counts under. */
export interface FilterTest {
  /** The query sets it: families have to pass. */
  active: boolean;
  passes: (family: Family) => boolean;
  values: (family: Family) => readonly string[];
}

/** What the user knows about a family, for the user's filters. */
export interface UserFacts {
  rating: (family: Family) => Rating;

  /** Ids of the user lists a family is on. */
  lists: (family: Family) => readonly string[];
}

/**
 * The test of every filter, for one query.
 *
 * @example
 * const tests = filterTests({ italic: true }, facts);
 * tests.italic.passes(lato); // true
 */
export function filterTests(
  filters: Filters,
  user: UserFacts,
): Record<FilterId, FilterTest> {
  const { sources, classes, variable, italic, weights } = filters;
  const { monospace, axes, scripts, rating, list } = filters;

  /** Families with no data for a filter count under {@link UNKNOWN}. */
  const known = <T>(
    value: T | undefined,
    values: (value: T) => readonly string[],
  ): readonly string[] => (value === undefined ? [UNKNOWN] : values(value));

  const hasAll = (have: readonly string[] | undefined, wanted: string[]) =>
    !!have && wanted.every((value) => have.includes(value));

  return {
    sources: {
      active: !!sources?.length,
      passes: (family) => sources!.includes(family.source),
      values: (family) => [family.source],
    },

    classes: {
      active: !!classes?.length,
      passes: (family) => classes!.includes(classChoice(family)),
      values: (family) => [classChoice(family)],
    },

    variable: {
      active: variable !== undefined,
      passes: (family) =>
        !!family.axes && family.axes.length > 0 === variable,
      values: (family) =>
        known(family.axes, (axes) => [axes.length ? "variable" : "static"]),
    },

    italic: {
      active: italic !== undefined,
      passes: (family) =>
        hasStyles(family) && family.italics.length > 0 === italic,
      values: (family) =>
        hasStyles(family)
          ? [family.italics.length ? "italic" : "upright"]
          : [UNKNOWN],
    },

    monospace: {
      active: monospace !== undefined,
      passes: (family) => isMonospace(family) === monospace,
      values: (family) =>
        known(isMonospace(family), (mono) => [
          mono ? "monospace" : "proportional",
        ]),
    },

    weights: {
      active: !!weights && Object.keys(weights).length > 0,
      passes: (family) => fits(weightRange(family), weights!),
      values: (family) => (weightRange(family) ? [] : [UNKNOWN]),
    },

    axes: {
      active: !!axes?.length,
      passes: (family) => hasAll(axisTags(family), axes!),
      values: (family) => known(axisTags(family), (tags) => tags),
    },

    scripts: {
      active: !!scripts?.length,
      passes: (family) => hasAll(scriptsOf(family), scripts!),
      values: (family) => known(scriptsOf(family), (found) => found),
    },

    rating: {
      active: !!rating,
      passes: (family) => {
        const stars = user.rating(family);

        return stars >= rating!.min && stars <= rating!.max;
      },
      values: (family) => [String(user.rating(family))],
    },

    list: {
      active: list !== undefined,
      passes: (family) => user.lists(family).includes(list!),
      values: (family) => user.lists(family),
    },
  };
}

/** Whether a source listed any styles of the family. */
function hasStyles(family: Family): boolean {
  return family.weights.length > 0 || family.italics.length > 0;
}

/** Whether a range of weights meets a need; an unknown one never does. */
function fits(
  range: ReturnType<typeof weightRange>,
  { lightest, boldest, count }: WeightNeed,
): boolean {
  if (!range) return false;

  return (
    (lightest === undefined || range.min <= lightest) &&
    (boldest === undefined || range.max >= boldest) &&
    (count === undefined || range.count >= count)
  );
}
