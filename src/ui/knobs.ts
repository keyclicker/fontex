/**
 * Knob rows: font, size and one per variation axis. A row has a lane
 * per variant, or a single shared lane while its knob is linked.
 */

import {
  axisKey,
  FONT_KEY,
  SIZE_KEY,
  SIZE_LIMITS,
  type Store,
  VARIANT_IDS,
  type VariantId,
} from "../state";
import { type Control, note, select, slider } from "./controls";
import { h } from "./dom";

// Friendly names of the registered axes; others show their raw tag
const AXIS_TITLES: Record<string, string> = {
  wght: "Weight",
  opsz: "Optical size",
  wdth: "Width",
  slnt: "Slant",
  ital: "Italic",
  GRAD: "Grade",
};

/** Axis tags of the fonts on screen, in first-seen order. */
export function axisTags(store: Store): string[] {
  const comparing = store.state.compare !== "off";
  const variants = comparing ? VARIANT_IDS : VARIANT_IDS.slice(0, 1);

  const tags = variants.flatMap((id) =>
    store.font(id).axes.map((axis) => axis.tag),
  );

  return [...new Set(tags)];
}

export function fontKnob(store: Store): Control {
  const options = store
    .fonts()
    .map((font) => ({ value: font.id, label: font.label }));

  return knobRow(store, FONT_KEY, "Font", (id, label) =>
    select({
      label,
      focusKey: `${FONT_KEY}:${id}`,
      options,
      get: () => store.state.variants[id].fontId,
      set: (fontId) => store.setFont(id, fontId),
    }),
  );
}

export function sizeKnob(store: Store): Control {
  return knobRow(store, SIZE_KEY, "Size", (id, label) =>
    slider({
      label,
      focusKey: `${SIZE_KEY}:${id}`,
      ...SIZE_LIMITS,
      step: 1,
      get: () => store.state.variants[id].size,
      set: (size) => store.setSize(id, size),
    }),
  );
}

export function axisKnob(store: Store, tag: string): Control {
  const title = AXIS_TITLES[tag] ?? tag;

  return knobRow(store, axisKey(tag), title, (id, label) => {
    const axis = store.axis(id, tag);
    if (!axis) return note("Not in this font");

    return slider({
      label,
      focusKey: `${axisKey(tag)}:${id}`,
      min: axis.min,
      max: axis.max,
      step: axisStep(axis.max - axis.min),
      get: () => store.axisValue(id, tag),
      set: (value) => store.setAxis(id, tag, value),

      auto:
        tag === "opsz"
          ? {
              get: () => store.usesAutoOpsz(id),
              set: (auto) => store.setAutoOpsz(id, auto),
            }
          : undefined,
    });
  });
}

// ---------------------------------------------------------------------
// Row
// ---------------------------------------------------------------------

/**
 * Build a titled row with a link toggle and the lanes it needs.
 * `makeLane` gets the variant to edit and its control's accessible
 * name, e.g. `Weight, B`.
 */
function knobRow(
  store: Store,
  key: string,
  title: string,
  makeLane: (id: VariantId, label: string) => Control,
): Control {
  const comparing = store.state.compare !== "off";
  const linked = store.isLinked(key);
  const split = comparing && !linked;

  // A shared lane edits through A; the store mirrors it onto B
  const variants = split ? VARIANT_IDS : VARIANT_IDS.slice(0, 1);
  const lanes = variants.map((id) =>
    makeLane(id, split ? `${title}, ${id.toUpperCase()}` : title),
  );

  const linkToggle = h(
    "button",
    {
      type: "button",
      class: "link",
      title: linked ? "Set A and B separately" : "Use one value for A and B",
      "aria-pressed": String(linked),
      "data-focus-key": `${key}:link`,
      onclick: () => store.setLinked(key, !linked),
    },
    linked ? "A = B" : "A ≠ B",
  );

  const el = h(
    "section",
    { class: "knob" },
    h(
      "header",
      { class: "knob-head" },
      h("h3", { class: "knob-title" }, title),
      comparing && linkToggle,
    ),
    ...lanes.map((lane, i) => {
      const owner = split ? variants[i] : "ab";

      return h(
        "div",
        { class: "lane", "data-variant": comparing && owner },
        comparing && badge(owner),
        lane.el,
      );
    }),
  );

  return { el, sync: () => lanes.forEach((lane) => lane.sync()) };
}

/** The colored A, B or shared marker in front of a lane. */
function badge(lane: VariantId | "ab"): HTMLElement {
  const text = lane === "ab" ? "A·B" : lane.toUpperCase();

  return h("span", { class: "badge", "data-variant": lane }, text);
}

/** Slider step that gives a few hundred stops across the axis. */
function axisStep(span: number): number {
  if (span >= 100) return 1;
  if (span >= 10) return 0.1;

  return 0.01;
}
