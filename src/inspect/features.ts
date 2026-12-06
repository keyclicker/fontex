/**
 * The feature list of the Inspect panel: the OpenType features of one
 * variant's font as rows, grouped so the ones people reach for come
 * first.
 */

import type { Feature } from "../core";

// ---------------------------------------------------------------------
// Model
// ---------------------------------------------------------------------

/** One feature of the font. */
export interface FeatureRow {
  /** Four-character tag, e.g. `ss01`. */
  tag: string;

  /** Its name; the font's own for a stylistic set or character variant. */
  name: string;

  /** One line on what it does. */
  description: string;

  /** Whether a browser applies it unasked. */
  default: boolean;

  /** A choice that outlived its font: the font doesn't have it. */
  absent: boolean;
}

/** Features that belong together, e.g. the figure styles. */
export interface FeatureGroup {
  id: string;
  title: string;
  rows: FeatureRow[];
}

/** Every feature of the font. */
export interface FeatureList {
  /** The switchable ones, most used first; no group is empty. */
  groups: FeatureGroup[];

  /**
   * Tags of the features the shaping engine applies where the script
   * needs them: nothing to switch.
   */
  shaper: string[];
}

// ---------------------------------------------------------------------
// Groups
// ---------------------------------------------------------------------

/** A group and what goes into it. */
interface GroupRule {
  id: string;
  title: string;

  /** Its features, in the order to list them. */
  tags?: readonly string[];

  /** Or a numbered family of tags, listed in tag order. */
  pattern?: RegExp;
}

// In the order the panel shows them
const GROUPS: readonly GroupRule[] = [
  {
    id: "ligatures",
    title: "Ligatures",
    tags: tags("liga clig dlig hlig"),
  },
  {
    id: "figures",
    title: "Figures",
    tags: tags(
      "lnum onum pnum tnum zero frac afrc numr dnom sups subs sinf ordn",
    ),
  },
  {
    id: "case",
    title: "Case",
    tags: tags("case cpsp smcp c2sc pcap c2pc unic titl"),
  },
  { id: "sets", title: "Stylistic sets", pattern: /^ss\d\d$/ },
  { id: "variants", title: "Character variants", pattern: /^cv\d\d$/ },
  {
    id: "alternates",
    title: "Alternates",
    tags: tags("calt salt swsh cswh hist aalt nalt ornm rand"),
  },
];

// Whatever no rule above takes: kerning, marks, script-specific forms
const OTHER: GroupRule = { id: "other", title: "Other" };

// Choices that outlived their font: set, but not in this one
const ABSENT: GroupRule = { id: "absent", title: "Not in this font" };

/** Split a list of tags written as one line. */
function tags(list: string): string[] {
  return list.split(" ");
}

/** Where a group rule puts a tag: its rank, or `-1` for elsewhere. */
function rankIn(rule: GroupRule, tag: string): number {
  if (rule.tags) return rule.tags.indexOf(tag);

  return rule.pattern?.test(tag) ? 0 : -1;
}

// ---------------------------------------------------------------------
// Listing
// ---------------------------------------------------------------------

/**
 * List the features of a font.
 *
 * @param features - The font's features; none while it isn't read.
 * @param chosen - Tags the user has switched. One the font doesn't
 *   have still gets a row, so it can be handed back.
 *
 * @example
 * const { groups } = listFeatures(inter.features);
 *
 * groups.map((group) => group.title); // ["Ligatures", "Figures", …]
 */
export function listFeatures(
  features: readonly Feature[] = [],
  chosen: readonly string[] = [],
): FeatureList {
  const rows = new Map<string, FeatureRow>();
  const shaper = new Set<string>();

  for (const feature of features) {
    if (feature.default === "shaper") {
      shaper.add(feature.tag);
      continue;
    }

    rows.set(feature.tag, {
      tag: feature.tag,
      name: feature.name,
      description: feature.description,
      default: feature.default === "on",
      absent: false,
    });
  }

  const absent = chosen
    .filter((tag) => !rows.has(tag) && !shaper.has(tag))
    .sort()
    .map((tag) => ({
      tag,
      name: tag,
      description: "Switched for another font; this one doesn't have it.",
      default: false,
      absent: true,
    }));

  const byTag = [...rows.values()].sort((a, b) => (a.tag < b.tag ? -1 : 1));
  const grouped = new Set<string>();

  const groups = GROUPS.map((rule) => {
    const members = byTag
      .filter((row) => rankIn(rule, row.tag) >= 0)
      .sort((a, b) => rankIn(rule, a.tag) - rankIn(rule, b.tag));

    for (const row of members) grouped.add(row.tag);

    return group(rule, members);
  });

  groups.push(
    group(
      OTHER,
      byTag.filter((row) => !grouped.has(row.tag)),
    ),
    group(ABSENT, absent),
  );

  return {
    groups: groups.filter(({ rows }) => rows.length > 0),
    shaper: [...shaper].sort(),
  };
}

function group({ id, title }: GroupRule, rows: FeatureRow[]): FeatureGroup {
  return { id, title, rows };
}

/**
 * Keep the rows whose tag or name holds every word of `text`,
 * ignoring case. Groups left empty are dropped.
 */
export function filterFeatures(
  groups: readonly FeatureGroup[],
  text: string,
): FeatureGroup[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);

  return groups
    .map((group) => ({
      ...group,
      rows: group.rows.filter((row) => {
        const key = `${row.tag} ${row.name}`.toLowerCase();

        return words.every((word) => key.includes(word));
      }),
    }))
    .filter(({ rows }) => rows.length > 0);
}

// ---------------------------------------------------------------------
// Choices
// ---------------------------------------------------------------------

/**
 * Whether a feature is applied, given the user's choice for it.
 *
 * @param choice - Forced on or off; `undefined` for the default.
 */
export function isOn(row: FeatureRow, choice: boolean | undefined): boolean {
  return choice ?? row.default;
}

/**
 * Whether two sets of feature choices force the same features the
 * same way.
 */
export function sameChoices(
  a: Readonly<Record<string, boolean>>,
  b: Readonly<Record<string, boolean>>,
): boolean {
  const tags = Object.keys(a);

  return (
    tags.length === Object.keys(b).length &&
    tags.every((tag) => a[tag] === b[tag])
  );
}

/**
 * The choice a click on a feature's switch leads to: the other state,
 * forced, or back to the default when that is the other state.
 *
 * @param choice - The choice so far; `undefined` for the default.
 * @returns The new choice; `undefined` for the default.
 */
export function flip(
  row: FeatureRow,
  choice: boolean | undefined,
): boolean | undefined {
  // A choice that outlived its font can only be handed back
  if (row.absent) return undefined;

  const next = !isOn(row, choice);

  return next === row.default ? undefined : next;
}

/** A switch's state in words, e.g. `On, switched from the default`. */
export function describeChoice(
  row: FeatureRow,
  choice: boolean | undefined,
): string {
  const state = isOn(row, choice) ? "On" : "Off";

  if (choice === undefined) return `${state} by default`;
  if (row.absent) return `Forced ${state.toLowerCase()}`;

  return `${state}: the default is ${row.default ? "on" : "off"}`;
}
