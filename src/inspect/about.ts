/**
 * The About section of the layers' panel: what a font's files say of
 * it, as rows of label and value, and several fonts' rows side by side.
 */

import type { FaceInfo } from "../catalog";
import type { LineMetrics, Stroke } from "../core";

// ---------------------------------------------------------------------
// Model
// ---------------------------------------------------------------------

/** One thing known about a font. */
export interface Fact {
  label: string;
  value: string;

  /** What the value means, or where it comes from. */
  hint?: string;

  /** Where the value leads, e.g. the designer's site. */
  href?: string;
}

/** Facts that belong together. */
export interface FactGroup {
  title: string;
  facts: Fact[];
}

/** A fact of several fonts: one row, a cell per font. */
export interface FactRow {
  label: string;
  hint?: string;

  /** One per font, in order; `undefined` where a font has no such fact. */
  cells: (Fact | undefined)[];
}

/** Rows that belong together. */
export interface FactTable {
  title: string;
  rows: FactRow[];
}

/** A named instance, as a point to move the axis knobs to. */
export interface Instance {
  name: string;

  /** Axis tag → value, for every axis of the font. */
  coordinates: Record<string, number>;
}

// ---------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------

const WIDTH_CLASSES = [
  "ultra-condensed",
  "extra-condensed",
  "condensed",
  "semi-condensed",
  "normal",
  "semi-expanded",
  "expanded",
  "extra-expanded",
  "ultra-expanded",
];

const FORMATS = {
  ttf: "TTF",
  otf: "OTF",
  ttc: "TTC",
  woff: "WOFF",
  woff2: "WOFF2",
};

const OUTLINES = {
  truetype: "TrueType outlines",
  cff: "CFF outlines",
  cff2: "CFF2 outlines",
  none: "no outlines",
};

/** A count, with thousands apart: `12,480`. */
export function count(value: number): string {
  return value.toLocaleString("en-US");
}

/** A length in font units, with a real minus sign: `−494`. */
function units(value: number): string {
  return String(value).replace("-", "−");
}

function lineOf({ ascender, descender, lineGap }: LineMetrics): string {
  return [ascender, descender, lineGap].map(units).join(" / ");
}

function strokeOf({ position, thickness }: Stroke): string {
  return `${units(position)}, ${units(thickness)} thick`;
}

// ---------------------------------------------------------------------
// Facts
// ---------------------------------------------------------------------

/**
 * A font in two or three words, for a collapsed header: `WOFF2,
 * variable`.
 */
export function summarize(info: FaceInfo): string {
  const format = FORMATS[info.container.format];

  return `${format}, ${info.axes.length ? "variable" : "static"}`;
}

/**
 * Lay out what a font's files say of it: names, metrics, widths,
 * contents and axes. A fact the font doesn't state is left out.
 */
export function describeFace(info: FaceInfo): FactGroup[] {
  const { names, metrics, container, coverage } = info;
  const facts = new Facts();

  // --- Names ---------------------------------------------------------

  facts.group("Names");
  facts.add("Family", names.family);
  facts.add("Style", names.style);
  facts.add("PostScript", names.postscriptName);
  facts.add("Version", names.version?.replace(/^Version\s+/i, ""));
  facts.add("Designer", names.designer, { href: names.designerUrl });
  facts.add("Foundry", names.manufacturer, { href: names.manufacturerUrl });
  facts.add("Licence", names.license ?? names.licenseUrl, {
    href: names.licenseUrl,
  });
  facts.add("Copyright", names.copyright);

  const file = [FORMATS[container.format], OUTLINES[container.outlines]];

  if (container.faceCount > 1) {
    file.push(`face ${container.face + 1} of ${container.faceCount}`);
  }
  if (info.files > 1) file.push(`${info.files} files`);

  facts.add("Format", file.join(", "));

  // --- Metrics -------------------------------------------------------

  facts.group("Metrics");
  facts.add("Units per em", metrics.unitsPerEm);

  const { line, lineSource } = metrics;

  if (line && lineSource) {
    const hint = `From ${lineSource}: what this browser sets lines with.`;

    facts.add("Ascender", units(line.ascender), { hint });
    facts.add("Descender", units(line.descender), { hint });
    facts.add("Line gap", units(line.lineGap), { hint });
  }

  const sets = "Ascender / descender / line gap of this table.";

  if (metrics.hhea) facts.add("hhea", lineOf(metrics.hhea), { hint: sets });
  if (metrics.typo) {
    facts.add("typo", lineOf(metrics.typo), {
      hint: metrics.useTypoMetrics
        ? `${sets} The font asks for these (USE_TYPO_METRICS).`
        : sets,
    });
  }
  if (metrics.win) facts.add("win", lineOf(metrics.win), { hint: sets });

  facts.add("Cap height", metrics.capHeight);
  facts.add("x-height", metrics.xHeight);

  if (metrics.italicAngle !== null) {
    facts.add("Italic angle", `${units(metrics.italicAngle)}°`);
  }
  if (metrics.underline) {
    facts.add("Underline", strokeOf(metrics.underline));
  }
  if (metrics.strikeout) {
    facts.add("Strikeout", strokeOf(metrics.strikeout));
  }

  const { xMin, yMin, xMax, yMax } = metrics.boundingBox;

  facts.add(
    "Bounding box",
    `${units(xMin)}, ${units(yMin)} to ${units(xMax)}, ${units(yMax)}`,
  );

  // --- Widths --------------------------------------------------------

  facts.group("Widths and classes");
  facts.add("Average width", metrics.avgCharWidth);
  facts.add("Widest advance", metrics.maxAdvanceWidth);
  facts.add("Fixed pitch", metrics.fixedPitch ? "Yes" : "No");
  facts.add("Weight class", metrics.weightClass);

  if (metrics.widthClass !== null) {
    const name = WIDTH_CLASSES[metrics.widthClass - 1];

    facts.add(
      "Width class",
      name ? `${metrics.widthClass}, ${name}` : metrics.widthClass,
    );
  }

  // --- Contents ------------------------------------------------------

  facts.group("Contents");
  facts.add("Glyphs", count(metrics.glyphCount), {
    hint:
      info.files > 1
        ? `Summed over ${info.files} files: a glyph two of them ` +
          "share counts twice."
        : undefined,
  });
  facts.add("Characters", count(coverage.count));
  facts.add("Features", info.features.length);
  facts.add("Tables", container.tables.length, {
    hint: container.tables.map((tag) => tag.trim()).join(", "),
  });

  // --- Axes ----------------------------------------------------------

  facts.group("Axes");

  for (const axis of info.axes) {
    const range = `${units(axis.min)} to ${units(axis.max)}`;

    facts.add(axis.tag, `${range}, default ${units(axis.default)}`, {
      hint: [axis.name, axis.hidden ? "The font hides it from users." : ""]
        .filter(Boolean)
        .join(". "),
    });
  }

  // --- Warnings ------------------------------------------------------

  facts.group("Unreadable tables");
  info.warnings.forEach((warning, i) => facts.add(String(i + 1), warning));

  return facts.groups.filter((group) => group.facts.length > 0);
}

/** Collects facts into groups, skipping what a font doesn't state. */
class Facts {
  readonly groups: FactGroup[] = [];

  /** Start a group: the facts added next go into it. */
  group(title: string): void {
    this.groups.push({ title, facts: [] });
  }

  /** Add a fact, unless its value is missing. */
  add(
    label: string,
    value: string | number | null | undefined,
    more: { hint?: string; href?: string | null } = {},
  ): void {
    if (value === null || value === undefined || value === "") return;

    this.groups.at(-1)!.facts.push({
      label,
      value: String(value),
      hint: more.hint || undefined,
      href: more.href ?? undefined,
    });
  }
}

/**
 * Put the facts of several fonts side by side: one row per label, in
 * the order the labels first appear.
 *
 * @param fonts - {@link describeFace} of each font.
 */
export function alignFacts(fonts: readonly FactGroup[][]): FactTable[] {
  const tables = new Map<string, Map<string, FactRow>>();

  fonts.forEach((groups, column) => {
    for (const { title, facts } of groups) {
      const rows = tables.get(title) ?? new Map<string, FactRow>();
      tables.set(title, rows);

      for (const fact of facts) {
        const row = rows.get(fact.label) ?? {
          label: fact.label,
          hint: fact.hint,
          cells: fonts.map(() => undefined),
        };

        row.cells[column] = fact;
        rows.set(fact.label, row);
      }
    }
  });

  return [...tables].map(([title, rows]) => ({
    title,
    rows: [...rows.values()],
  }));
}

// ---------------------------------------------------------------------
// Instances
// ---------------------------------------------------------------------

/** The named instances of a font, each with a name of its own. */
export function instancesOf(info: FaceInfo): Instance[] {
  const taken = new Set<string>();

  return info.instances.map((instance, i) => {
    let name = instance.name || `Instance ${i + 1}`;

    // Two instances may share a name: the later one says which it is
    if (taken.has(name)) name = `${name} (${i + 1})`;
    taken.add(name);

    return {
      name,
      coordinates: Object.fromEntries(
        info.axes.map((axis, j) => [axis.tag, instance.coordinates[j]]),
      ),
    };
  });
}

/**
 * The instance a set of axis values sits on, if any.
 *
 * @param values - Axis tag → value, as the text is drawn. An axis left
 *   out, as one the font pins to a single value, matches any instance.
 */
export function instanceAt(
  instances: readonly Instance[],
  values: Record<string, number>,
): Instance | undefined {
  return instances.find(({ coordinates }) =>
    Object.entries(coordinates).every(
      ([tag, value]) => !(tag in values) || values[tag] === value,
    ),
  );
}
