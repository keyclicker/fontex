/** The side panel: compare mode, text, fonts and knobs. */

import { SAMPLES } from "../samples";
import type { CompareMode, OverlayStyle, Store } from "../state";
import { type Control, segmented } from "./controls";
import { h } from "./dom";
import { axisKnob, axisTags, fontKnob, sizeKnob } from "./knobs";

const FONT_FILE_TYPES = ".ttf,.otf,.woff,.woff2";

const OVERLAY_HINTS: Record<OverlayStyle, string> = {
  tint:
    "A warm, B cool; where they agree the ink goes neutral. " +
    "Blending may switch text to grayscale antialiasing.",
  difference:
    "Only pixels that differ light up. " +
    "Blending may switch text to grayscale antialiasing.",
  flip:
    "One variant at a time, rendered natively. " +
    "Press X or click a label above the text to flip.",
};

/** Build the panel and keep it in step with the store. */
export function createPanel(store: Store): HTMLElement {
  const sections = [
    headSection(store),
    compareSection(store),
    textSection(store),
    fontSection(store),
    knobSection(store),
  ];

  const el = h(
    "aside",
    { class: "panel", "aria-label": "Controls" },
    ...sections.map((section) => section.el),
  );

  store.subscribe(() => sections.forEach((section) => section.sync()));
  sections.forEach((section) => section.sync());

  return el;
}

// ---------------------------------------------------------------------
// Sections
// ---------------------------------------------------------------------

function headSection(store: Store): Control {
  const themeToggle = h("button", {
    type: "button",
    class: "ghost",
    onclick: () => {
      store.setTheme(store.state.theme === "dark" ? "light" : "dark");
    },
  });

  const el = h(
    "header",
    { class: "panel-head" },
    h("h1", { class: "wordmark" }, "Fontex"),
    themeToggle,
  );

  const sync = (): void => {
    const next = store.state.theme === "dark" ? "Light" : "Dark";

    themeToggle.textContent = next;
    themeToggle.title = `Switch to the ${next.toLowerCase()} theme`;
  };

  return { el, sync };
}

function compareSection(store: Store): Control {
  const mode = segmented<CompareMode>(
    "Compare",
    [
      { value: "off", label: "Off" },
      { value: "split", label: "Side by side" },
      { value: "overlay", label: "Overlay" },
    ],
    () => store.state.compare,
    (value) => store.setCompare(value),
  );

  const style = segmented<OverlayStyle>(
    "Overlay style",
    [
      { value: "tint", label: "Tint" },
      { value: "difference", label: "Difference" },
      { value: "flip", label: "Flip" },
    ],
    () => store.state.overlay,
    (value) => store.setOverlay(value),
  );

  const hint = h("p", { class: "hint" });
  const overlayOptions = h("div", { class: "stack" }, style.el, hint);

  const el = section("Compare", mode.el, overlayOptions);

  const sync = (): void => {
    mode.sync();
    style.sync();

    overlayOptions.hidden = store.state.compare !== "overlay";
    hint.textContent = OVERLAY_HINTS[store.state.overlay];
  };

  return { el, sync };
}

function textSection(store: Store): Control {
  const field: HTMLTextAreaElement = h("textarea", {
    class: "text-field",
    rows: 4,
    spellcheck: "false",
    "aria-label": "Sample text",
    oninput: () => store.setText(field.value),
  });

  const samples = SAMPLES.map((sample) =>
    h(
      "button",
      {
        type: "button",
        class: "ghost",
        onclick: () => store.setText(sample.text),
      },
      sample.label,
    ),
  );

  const el = section("Text", field, h("div", { class: "chips" }, ...samples));

  const sync = (): void => {
    // Rewriting the value would reset the caret mid-typing
    if (field.value !== store.state.text) field.value = store.state.text;
  };

  return { el, sync };
}

/** The font knob plus the ways to load more fonts. */
function fontSection(store: Store): Control {
  const picker: HTMLInputElement = h("input", {
    type: "file",
    accept: FONT_FILE_TYPES,
    multiple: true,
    hidden: true,
    onchange: () => {
      for (const file of picker.files ?? []) void store.addFontFile(file);
      picker.value = "";
    },
  });

  const urlField: HTMLInputElement = h("input", {
    type: "url",
    class: "url-field",
    placeholder: "…or paste a font URL, Enter",
    "aria-label": "Font URL",
    onkeydown: (event) => {
      const url = urlField.value.trim();
      if ((event as KeyboardEvent).key !== "Enter" || !url) return;

      void store.addFontUrl(url);
      urlField.value = "";
    },
  });

  const loaders = h(
    "div",
    { class: "loaders" },
    h(
      "button",
      { type: "button", class: "ghost", onclick: () => picker.click() },
      "Load file…",
    ),
    urlField,
    picker,
  );

  const notice = h("p", { class: "hint", role: "status" });
  const knob = rebuilt(store, () => [fontKnob(store)]);

  const el = h("div", { class: "panel-block" }, knob.el, loaders, notice);

  const sync = (): void => {
    knob.sync();

    notice.textContent = store.notice;
    notice.hidden = !store.notice;
  };

  return { el, sync };
}

/** Weight, size, optical size, then any other axis. */
function knobSection(store: Store): Control {
  return rebuilt(store, () => {
    const tags = axisTags(store);
    const rest = tags.filter((tag) => tag !== "wght" && tag !== "opsz");

    const knob = (tag: string): Control[] =>
      tags.includes(tag) ? [axisKnob(store, tag)] : [];

    return [
      ...knob("wght"),
      sizeKnob(store),
      ...knob("opsz"),
      ...rest.flatMap(knob),
    ];
  });
}

// ---------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------

/** A titled panel block. */
function section(title: string, ...children: HTMLElement[]): HTMLElement {
  return h(
    "section",
    { class: "panel-block" },
    h("h2", { class: "block-title" }, title),
    ...children,
  );
}

/**
 * Host for knob rows, rebuilt when the store reports a structural
 * change. Keyboard focus survives the rebuild through `data-focus-key`.
 */
function rebuilt(store: Store, build: () => Control[]): Control {
  const el = h("div", { class: "knobs" });
  let rows: Control[] = [];

  const rebuild = (): void => {
    const active = document.activeElement;
    const focusKey =
      active instanceof HTMLElement && el.contains(active)
        ? active.dataset.focusKey
        : undefined;

    rows = build();
    el.replaceChildren(...rows.map((row) => row.el));
    rows.forEach((row) => row.sync());

    if (focusKey) {
      el.querySelector<HTMLElement>(`[data-focus-key="${focusKey}"]`)?.focus();
    }
  };

  store.subscribe((change) => {
    if (change === "structure") rebuild();
  });
  rebuild();

  return { el, sync: () => rows.forEach((row) => row.sync()) };
}
