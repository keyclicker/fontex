/**
 * From a family record to knobs, and from knob values to CSS.
 *
 * This is where a static family becomes usable next to a variable
 * one: its weights turn into a `wght` knob that snaps, its italics
 * into an `ital` knob with two positions. {@link fontCss} then writes
 * those as `font-weight` and `font-style`, and real variation axes as
 * `font-variation-settings`.
 */

import { fontStack, type FontState } from "./marks";
import type { AxisRange, Family, FontAxis } from "./types";

/** The weight CSS calls `normal`. */
export const REGULAR = 400;

// A feature tag CSS takes: four printable ASCII characters, and none
// that would end the string it is written in
const FEATURE_TAG = /^[ !#-[\]-~]{4}$/;

// What CSS accepts in `font-weight`
const CSS_WEIGHT = { min: 1, max: 1000 } as const;

/**
 * The knobs a family exposes.
 *
 * - Its variation axes, minus the ones a font pins to one value.
 * - `wght` with `stops`, when weight isn't an axis and the family has
 *   more than one.
 * - `ital` with stops `[0, 1]`, when it has uprights and italics as
 *   separate faces.
 *
 * A weight that only exists upright (or only italic) is still a stop:
 * the browser then picks the nearest weight of the asked style.
 */
export function knobAxes(family: Family): FontAxis[] {
  const axes: FontAxis[] = (family.axes ?? []).filter(
    (axis) => axis.min < axis.max,
  );
  const has = (tag: string): boolean => axes.some((axis) => axis.tag === tag);

  const weights = [...new Set([...family.weights, ...family.italics])].sort(
    (a, b) => a - b,
  );

  if (!has("wght") && weights.length > 1) {
    axes.push({
      tag: "wght",
      min: weights[0],
      default: nearest(weights, REGULAR),
      max: weights[weights.length - 1],
      stops: weights,
    });
  }

  if (!has("ital") && family.weights.length && family.italics.length) {
    axes.push({ tag: "ital", min: 0, default: 0, max: 1, stops: [0, 1] });
  }

  return axes;
}

/** Pull `value` onto the axis: its nearest stop, or into its range. */
export function snapToAxis(axis: FontAxis, value: number): number {
  if (axis.stops) return nearest(axis.stops, value);

  return Math.min(axis.max, Math.max(axis.min, value));
}

/**
 * CSS declarations that render a font at the given knob values.
 *
 * @param font - A loaded font; only its CSS family and axes are read.
 * @param values - Axis tag → value. An axis left out stays at the
 *   browser's choice, which is how `opsz` follows the font size.
 * @param state - How the text stands in the font: picks the mark the
 *   family is followed by; see {@link fontStack}.
 * @returns Property → value, ready for `restyle()`. Synthesis is off:
 *   a missing bold or italic shows as missing, never faked.
 */
export function fontCss(
  font: { family: string; axes: FontAxis[] },
  values: Record<string, number>,
  state: FontState = "ready",
): Record<string, string> {
  const variations: string[] = [];
  let weight = "normal";
  let style = "normal";

  for (const axis of font.axes) {
    const value = values[axis.tag];
    if (value === undefined) continue;

    // The weight goes out both ways: the property picks the face,
    // the variation setting pins the exact value on a `wght` axis
    if (axis.tag === "wght") {
      const { min, max } = CSS_WEIGHT;
      weight = String(Math.min(max, Math.max(min, value)));
    }

    if (!axis.stops) variations.push(`"${axis.tag}" ${value}`);
    else if (axis.tag === "ital" && value >= 0.5) style = "italic";
  }

  return {
    "font-family": fontStack(font.family, state),
    "font-weight": weight,
    "font-style": style,
    "font-variation-settings": variations.join(", ") || "normal",
    "font-synthesis": "none",
  };
}

/**
 * CSS `font-feature-settings` for the OpenType features a user
 * switched away from the font's default.
 *
 * @param choices - Feature tag → forced on or off. A feature left at
 *   its default has no entry, and is not written.
 *
 * @example
 * featureSettings({ ss01: true, liga: false }); // '"liga" 0, "ss01" 1'
 * featureSettings({}); // "normal"
 */
export function featureSettings(choices: Record<string, boolean>): string {
  const settings = Object.keys(choices)
    .filter((tag) => FEATURE_TAG.test(tag))
    .sort()
    .map((tag) => `"${tag}" ${choices[tag] ? 1 : 0}`);

  return settings.join(", ") || "normal";
}

/**
 * `font-weight` descriptor for a face: the range of its `wght` axis,
 * so the `font-weight` property can drive it, else one weight.
 *
 * @param weight - The face's weight when it has no `wght` axis.
 */
export function weightDescriptor(
  axes: readonly AxisRange[],
  weight = REGULAR,
): string {
  const axis = axes.find((candidate) => candidate.tag === "wght");
  if (!axis) return String(weight);

  const { min, max } = CSS_WEIGHT;

  return `${Math.max(min, axis.min)} ${Math.min(max, axis.max)}`;
}

/**
 * The weights a variable family is usually named at: every hundred
 * its `wght` axis covers, or regular alone without one.
 */
export function namedWeights(axes: readonly AxisRange[]): number[] {
  const axis = axes.find((candidate) => candidate.tag === "wght");
  if (!axis) return [REGULAR];

  const weights: number[] = [];
  for (let weight = 100; weight <= 1000; weight += 100) {
    if (weight >= axis.min && weight <= axis.max) weights.push(weight);
  }

  return weights;
}

// ---------------------------------------------------------------------
// Style names
// ---------------------------------------------------------------------

// Checked in order: `extra bold` must win over `bold`
const WEIGHT_NAMES: readonly [pattern: RegExp, weight: number][] = [
  [/(extra|ultra)[ -]?light/, 200],
  [/(extra|ultra)[ -]?bold/, 800],
  [/(extra|ultra)[ -]?black/, 950],
  [/(semi|demi)[ -]?bold|demi/, 600],
  [/thin|hairline/, 100],
  [/light/, 300],
  [/medium/, 500],
  [/bold/, 700],
  [/black|heavy/, 900],
];

/**
 * Read weight and slant out of a face's style name, e.g.
 * `Condensed Extra Bold Italic` → 800, italic. Names that mention no
 * weight (`Regular`, `Book`, `Condensed`) count as 400.
 */
export function parseStyleName(style: string): {
  weight: number;
  italic: boolean;
} {
  const name = style.toLowerCase();
  const match = WEIGHT_NAMES.find(([pattern]) => pattern.test(name));

  return {
    weight: match ? match[1] : REGULAR,
    italic: /italic|oblique/.test(name),
  };
}

/** What type designers call each hundred of the weight scale. */
const WEIGHT_LABELS: Record<number, string> = {
  100: "Thin",
  200: "Extra light",
  300: "Light",
  400: "Regular",
  500: "Medium",
  600: "Semibold",
  700: "Bold",
  800: "Extra bold",
  900: "Black",
};

/**
 * Name a style the way a font menu does, e.g. `Semibold Italic`, or
 * `Italic` at regular. A weight off the hundreds goes by its number.
 */
export function styleName(style: { weight: number; italic: boolean }): string {
  const weight = WEIGHT_LABELS[style.weight] ?? String(style.weight);

  if (!style.italic) return weight;

  return style.weight === REGULAR ? "Italic" : `${weight} Italic`;
}

/** The member of `values` closest to `target`; the lower on a tie. */
export function nearest(values: number[], target: number): number {
  return values.reduce((best, value) =>
    Math.abs(value - target) < Math.abs(best - target) ? value : best,
  );
}
