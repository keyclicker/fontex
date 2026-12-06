/**
 * The stage: sample text as plain DOM text in the real font, one layer
 * per variant. No canvas, transforms or forced smoothing, so glyphs
 * rasterize exactly as they would on any page.
 */

import { type Store, VARIANT_IDS, type VariantId } from "../state";
import { h } from "./dom";

/** Build the stage and repaint it, at most once per frame. */
export function createStage(store: Store): HTMLElement {
  const layers = perVariant((id) =>
    h("p", { class: "layer", "data-variant": id }),
  );

  const captions = perVariant(() => h("span", { class: "chip-text" }));

  const chips = perVariant((id) =>
    h(
      "button",
      {
        type: "button",
        class: "chip",
        "data-variant": id,
        onclick: () => store.show(id),
      },
      h("span", { class: "badge", "data-variant": id }, id.toUpperCase()),
      captions[id],
    ),
  );

  const el = h(
    "main",
    { class: "stage" },
    h("header", { class: "legend" }, chips.a, chips.b),
    h("div", { class: "sheet" }, layers.a, layers.b),
  );

  const render = (): void => {
    const { compare, overlay, shown, text } = store.state;
    const flipping = compare === "overlay" && overlay === "flip";

    // One attribute picks the layout: off, split, tint, difference, flip
    el.dataset.view = compare === "overlay" ? overlay : compare;
    el.dataset.shown = shown;

    for (const id of VARIANT_IDS) {
      const layer = layers[id];

      // Untouched nodes and styles keep their layout
      if (layer.textContent !== text) layer.textContent = text;
      restyle(layer, layerStyle(store, id));

      captions[id].textContent = caption(store, id);
      chips[id].disabled = !flipping;
      chips[id].setAttribute("aria-pressed", String(flipping && shown === id));
    }
  };

  let frame = 0;

  store.subscribe(() => {
    frame ||= requestAnimationFrame(() => {
      frame = 0;
      render();
    });
  });

  window.addEventListener("keydown", (event) => flipOnKey(store, event));
  render();

  return el;
}

/** Build one value per variant. */
function perVariant<T>(make: (id: VariantId) => T): Record<VariantId, T> {
  return { a: make("a"), b: make("b") };
}

// ---------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------

/** Inline styles that put a variant's settings on its layer. */
function layerStyle(store: Store, id: VariantId): Record<string, string> {
  const variant = store.state.variants[id];
  const font = store.font(id);
  const auto = store.usesAutoOpsz(id);

  // With auto on, `opsz` stays out: the browser derives it from size
  const settings = font.axes
    .filter((axis) => !(auto && axis.tag === "opsz"))
    .map((axis) => `"${axis.tag}" ${variant.axes[axis.tag]}`);

  return {
    "font-family": `"${font.family}"`,
    "font-size": `${variant.size}px`,
    "font-optical-sizing": auto ? "auto" : "none",
    "font-variation-settings": settings.join(", ") || "normal",
  };
}

// What `restyle` last wrote to each element
const applied = new WeakMap<HTMLElement, Record<string, string>>();

/** Write only the properties whose value changed. */
function restyle(el: HTMLElement, style: Record<string, string>): void {
  const previous = applied.get(el) ?? {};

  for (const [property, value] of Object.entries(style)) {
    if (previous[property] !== value) el.style.setProperty(property, value);
  }

  applied.set(el, style);
}

/** Legend line, e.g. `Inter · wght 400 · opsz auto · 28px`. */
function caption(store: Store, id: VariantId): string {
  const variant = store.state.variants[id];
  const font = store.font(id);

  const axes = font.axes.map((axis) => {
    const auto = axis.tag === "opsz" && store.usesAutoOpsz(id);

    return `${axis.tag} ${auto ? "auto" : variant.axes[axis.tag]}`;
  });

  return [font.label, ...axes, `${variant.size}px`].join(" · ");
}

// ---------------------------------------------------------------------
// Flip
// ---------------------------------------------------------------------

const FLIP_KEY = "x";

// Controls that take letter keys for themselves
const TYPING_TARGETS =
  "textarea, select, input:not([type=range], [type=checkbox])";

/** `X` swaps the shown variant, unless the user is typing. */
function flipOnKey(store: Store, event: KeyboardEvent): void {
  const { compare, overlay, shown } = store.state;
  const flipping = compare === "overlay" && overlay === "flip";

  const modified = event.ctrlKey || event.metaKey || event.altKey;
  if (!flipping || modified || event.key.toLowerCase() !== FLIP_KEY) return;

  const target = event.target;
  if (target instanceof Element && target.closest(TYPING_TARGETS)) return;

  event.preventDefault();
  store.show(shown === "a" ? "b" : "a");
}
