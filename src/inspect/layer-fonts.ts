/**
 * Layer fonts carried in custom properties: one write on a container
 * restyles every element below it that is set in a layer's font, such
 * as the cells of the character grid or the unseen lines of aligned
 * text.
 */

import type { LayerId } from "./inspect.svelte";

/** The properties that set text in a layer's font and settings. */
const FONT_PROPERTIES = [
  "font-family",
  "font-feature-settings",
  "font-optical-sizing",
  "font-size",
  "font-style",
  "font-variation-settings",
  "font-weight",
] as const;

/** The custom property that carries one of a layer's font properties. */
function varOf(id: LayerId, property: string): string {
  return `--${id}-${property}`;
}

/**
 * A layer's font as custom properties, `--a-font-family` and so on,
 * to write on a container.
 *
 * @param style - The layer's font as inline styles.
 */
export function fontVars(
  id: LayerId,
  style: Record<string, string>,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(style).map(([property, value]) => [
      varOf(id, property),
      value,
    ]),
  );
}

/**
 * The inline style that sets text in a layer's font, read from the
 * custom properties {@link fontVars} wrote above it. It never changes,
 * so an element styled with it is never written again.
 *
 * @example
 * fontFromVars("a"); // "font-family: var(--a-font-family); …"
 */
export function fontFromVars(id: LayerId): string {
  return FONT_PROPERTIES.map(
    (property) => `${property}: var(${varOf(id, property)})`,
  ).join("; ");
}

/**
 * Custom properties named `--<prefix>-font-*` that stand for a layer's
 * font, read from the custom properties {@link fontVars} wrote above.
 */
export function fontAlias(prefix: string, id: LayerId): Record<string, string> {
  return Object.fromEntries(
    FONT_PROPERTIES.map((property) => [
      `--${prefix}-${property}`,
      `var(${varOf(id, property)})`,
    ]),
  );
}
