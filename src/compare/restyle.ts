/** Change-only inline styling, for elements that must not reflow. */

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
