/** Change-only inline styling, for elements that must not reflow. */

import type { Attachment } from "svelte/attachments";

// What `restyle` last wrote to each element
const applied = new WeakMap<HTMLElement, Record<string, string>>();

/**
 * Write only the inline style properties whose value changed, so
 * untouched elements keep their layout.
 *
 * @param el - Element to style.
 * @param style - CSS property → value; custom properties included.
 */
export function restyle(el: HTMLElement, style: Record<string, string>): void {
  const previous = applied.get(el) ?? {};

  for (const [property, value] of Object.entries(style)) {
    if (previous[property] !== value) el.style.setProperty(property, value);
  }

  applied.set(el, style);
}

/**
 * Keep an element's inline styles in step with reactive state:
 * written at most once per frame, however often the state moves, and
 * only where a value changed. The first write is immediate, so the
 * element never shows a frame in the wrong style.
 *
 * @param style - Reads the state; returns CSS property → value.
 *
 * @example
 * <p {@attach styled(() => ({ "font-size": `${size}px` }))}>…</p>
 */
export function styled(
  style: () => Record<string, string>,
): Attachment<HTMLElement> {
  return (el) => {
    // Read here: a change of the state it reads runs this again
    const next = style();

    if (!applied.has(el)) return restyle(el, next);

    const frame = requestAnimationFrame(() => restyle(el, next));

    // A newer style takes the frame over
    return () => cancelAnimationFrame(frame);
  };
}
