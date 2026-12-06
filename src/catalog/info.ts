/**
 * Font information: which face of a family a style draws with, and
 * the description of that face, merged from the files it is made of.
 *
 * A web font may come as a dozen files for one face, split by script.
 * Each is a font of its own to the reader; here they become one.
 */

import {
  type Axis,
  type Coverage,
  type Feature,
  type FontInfo,
  type LayoutTable,
  readFont,
} from "../core";
import { REGULAR } from "./style";
import type {
  AxisRange,
  FaceInfo,
  FaceStyle,
  Family,
  PreviewStyle,
} from "./types";

// ---------------------------------------------------------------------
// Faces
// ---------------------------------------------------------------------

/**
 * The face of a family that draws at the given knob values.
 *
 * @param values - Axis tag → value, as {@link fontCss} takes them.
 *
 * @example
 * faceStyle(lato, { wght: 700, ital: 1 }); // { italic: true, weight: 700 }
 * faceStyle(inter, { wght: 650 }); // { italic: false }
 */
export function faceStyle(
  family: Family,
  values: Record<string, number>,
): FaceStyle {
  const hasAxis = (tag: string): boolean =>
    !!family.axes?.some((axis) => axis.tag === tag);

  // Italic is a face of its own unless `ital` is an axis of the font
  const italic =
    family.italics.length > 0 &&
    (family.weights.length === 0 || (!hasAxis("ital") && values.ital >= 0.5));

  const weights = italic ? family.italics : family.weights;
  if (hasAxis("wght") || weights.length < 2) return { italic };

  return { italic, weight: matchWeight(weights, values.wght ?? REGULAR) };
}

/**
 * The real style of a family closest to the one wanted: what a list
 * row draws instead of faking a weight or a slant.
 *
 * - Italic only where the family has italics; an italic-only family
 *   draws italic either way.
 * - A `wght` axis takes the weight into its range; static faces give
 *   the weight the browser would match (see {@link matchWeight}).
 * - A family that lists no styles, like a font file of the user's,
 *   draws its one face: the wanted style is passed through.
 *
 * @example
 * drawnStyle(lato, { weight: 600, italic: true }); // 700, italic
 * drawnStyle(abel, { weight: 700, italic: true }); // 400, upright
 */
export function drawnStyle(
  family: Family,
  wanted: PreviewStyle,
): PreviewStyle {
  const { weights, italics } = family;
  if (weights.length === 0 && italics.length === 0) return wanted;

  const italic = italics.length > 0 && (wanted.italic || weights.length === 0);
  const axis = family.axes?.find(({ tag }) => tag === "wght");

  const weight = axis
    ? Math.min(axis.max, Math.max(axis.min, wanted.weight))
    : matchWeight(italic ? italics : weights, wanted.weight);

  return { weight, italic };
}

/** Tell faces apart in a key: `normal`, `italic 700`. */
export function faceKey({ italic, weight }: FaceStyle): string {
  const slant = italic ? "italic" : "normal";

  return weight === undefined ? slant : `${slant} ${weight}`;
}

/**
 * The weight a browser picks when `wanted` isn't among a family's:
 * the CSS font matching rule. Around regular it looks up to 500
 * first; below 400 it prefers lighter, above 500 heavier.
 *
 * @param weights - What the family has; not empty.
 *
 * @example
 * matchWeight([300, 700], 400); // 300
 * matchWeight([300, 700], 600); // 700
 */
export function matchWeight(
  weights: readonly number[],
  wanted: number,
): number {
  if (weights.includes(wanted)) return wanted;

  const lighter = weights.filter((w) => w < wanted).sort((a, b) => b - a);
  const heavier = weights.filter((w) => w > wanted).sort((a, b) => a - b);

  if (wanted < 400) return [...lighter, ...heavier][0];
  if (wanted > 500) return [...heavier, ...lighter][0];

  const [near] = heavier.filter((weight) => weight <= 500);

  return near ?? [...lighter, ...heavier][0];
}

/**
 * The files of one face, out of a family's `@font-face` declarations:
 * the ones with its slant and, for a static face, its weight.
 */
export function filesOf<T extends { descriptors: FontFaceDescriptors }>(
  files: readonly T[],
  style: FaceStyle,
): T[] {
  return files.filter(
    ({ descriptors }) =>
      (descriptors.style === "italic") === style.italic &&
      (style.weight === undefined ||
        descriptors.weight === String(style.weight)),
  );
}

/** The ranges of a font's axes: what a family record keeps of them. */
export function axisRanges(axes: readonly Axis[]): AxisRange[] {
  return axes.map(({ tag, min, default: start, max }) => ({
    tag,
    min,
    default: start,
    max,
  }));
}

// ---------------------------------------------------------------------
// Merging
// ---------------------------------------------------------------------

/**
 * Read the files of one face and describe them as one.
 *
 * @param unread - Files of the face left out; see {@link FaceInfo}.
 * @throws {FontReadError} If a file can't be read.
 */
export async function readFace(
  files: readonly (ArrayBuffer | Uint8Array)[],
  unread = 0,
): Promise<FaceInfo> {
  const infos: FontInfo[] = [];

  for (const file of files) infos.push(await readFont(file));

  return mergeInfo(infos, unread);
}

/**
 * Describe a face from the descriptions of its files.
 *
 * @param infos - One per file read; not empty.
 * @param unread - Files of the face left out; see {@link FaceInfo}.
 */
export function mergeInfo(infos: readonly FontInfo[], unread = 0): FaceInfo {
  const [first] = infos;

  const glyphCount = infos.reduce(
    (sum, info) => sum + info.metrics.glyphCount,
    0,
  );

  return {
    ...first,
    metrics: { ...first.metrics, glyphCount },
    features: mergeFeatures(infos.map((info) => info.features)),
    coverage: mergeCoverage(infos.map((info) => info.coverage)),
    warnings: [...new Set(infos.flatMap((info) => info.warnings))],
    files: infos.length,
    unread,
  };
}

// The order `Feature.tables` lists them in
const LAYOUT_TABLES: readonly LayoutTable[] = ["GSUB", "GPOS"];

/**
 * Union of feature lists, by tag and sorted by it. The font's own
 * name for a feature wins over the registered one.
 */
export function mergeFeatures(lists: readonly Feature[][]): Feature[] {
  const byTag = new Map<string, Feature>();

  for (const feature of lists.flat()) {
    const known = byTag.get(feature.tag);
    const named = known?.namedByFont ? known : feature;

    byTag.set(feature.tag, {
      ...named,
      tables: LAYOUT_TABLES.filter(
        (table) =>
          feature.tables.includes(table) || known?.tables.includes(table),
      ),
    });
  }

  return [...byTag.values()].sort((a, b) => (a.tag < b.tag ? -1 : 1));
}

/** Union of coverages: every code point one of them has. */
export function mergeCoverage(coverages: readonly Coverage[]): Coverage {
  const sorted = coverages
    .flatMap((coverage) => coverage.ranges)
    .sort((a, b) => a[0] - b[0]);

  const ranges: [number, number][] = [];

  for (const [first, last] of sorted) {
    const open = ranges.at(-1);

    // Overlapping or touching the range before: one run
    if (open && first <= open[1] + 1) open[1] = Math.max(open[1], last);
    else ranges.push([first, last]);
  }

  const count = ranges.reduce(
    (sum, [first, last]) => sum + last - first + 1,
    0,
  );

  return { count, ranges };
}
