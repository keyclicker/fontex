/** DOM construction helper. */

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
