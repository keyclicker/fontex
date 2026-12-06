/** DOM helpers: element construction and change-only styling. */

/** An attribute value, or a listener for `on<event>` keys. */
type AttrValue = string | number | boolean | null | undefined | EventListener;

/** A child node; `null` and `false` are skipped. */
type Child = Node | string | null | false;

/**
 * Create an element.
 *
 * @param tag - Element name.
 * @param attrs - Attributes to set. `on<event>` keys take listeners,
 *   `true` sets a bare attribute, `null`/`false` skip it.
 * @param children - Nodes or strings to append.
 */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, AttrValue> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);

  for (const [name, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;

    if (typeof value === "function") {
      el.addEventListener(name.slice(2), value);
    } else {
      el.setAttribute(name, value === true ? "" : String(value));
    }
  }

  el.append(...children.filter((child) => child !== null && child !== false));

  return el;
}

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
