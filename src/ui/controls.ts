/** Store-agnostic input widgets. Each reads through `get`, on `sync`. */

import { clamp } from "../state";
import { h } from "./dom";

/** A widget: its element, and a way to refresh it from the state. */
export interface Control {
  readonly el: HTMLElement;
  sync(): void;
}

/** One choice of a {@link segmented} or {@link select} control. */
export interface Option<T extends string> {
  value: T;
  label: string;
}

// ---------------------------------------------------------------------
// Segmented buttons
// ---------------------------------------------------------------------

/** A row of mutually exclusive buttons. */
export function segmented<T extends string>(
  label: string,
  options: readonly Option<T>[],
  get: () => T,
  set: (value: T) => void,
): Control {
  const buttons = options.map((option) =>
    h(
      "button",
      { type: "button", class: "segment", onclick: () => set(option.value) },
      option.label,
    ),
  );

  const el = h(
    "div",
    { class: "segmented", role: "group", "aria-label": label },
    ...buttons,
  );

  const sync = (): void => {
    const current = get();

    buttons.forEach((button, i) => {
      button.setAttribute("aria-pressed", String(options[i].value === current));
    });
  };

  return { el, sync };
}

// ---------------------------------------------------------------------
// Select
// ---------------------------------------------------------------------

export interface SelectSpec<T extends string> {
  label: string;
  /** Lets the panel restore focus after it rebuilds the control. */
  focusKey: string;
  options: readonly Option<T>[];
  get(): T;
  set(value: T): void;
}

/** A dropdown. */
export function select<T extends string>(spec: SelectSpec<T>): Control {
  const el: HTMLSelectElement = h(
    "select",
    {
      class: "select",
      "aria-label": spec.label,
      "data-focus-key": spec.focusKey,
      onchange: () => spec.set(el.value as T),
    },
    ...spec.options.map((option) =>
      h("option", { value: option.value }, option.label),
    ),
  );

  return { el, sync: () => void (el.value = spec.get()) };
}

// ---------------------------------------------------------------------
// Slider
// ---------------------------------------------------------------------

export interface SliderSpec {
  label: string;
  /** Lets the panel restore focus after it rebuilds the control. */
  focusKey: string;
  min: number;
  max: number;
  step: number;
  get(): number;
  set(value: number): void;
  /** Adds an "auto" checkbox that takes the value over. */
  auto?: {
    get(): boolean;
    set(auto: boolean): void;
  };
}

/** A range slider paired with a number field for exact values. */
export function slider(spec: SliderSpec): Control {
  const { min, max, step, auto } = spec;
  const decimals = Math.max(0, -Math.floor(Math.log10(step)));

  const format = (value: number): string => String(+value.toFixed(decimals));

  const range: HTMLInputElement = h("input", {
    type: "range",
    class: "slider-range",
    min,
    max,
    step,
    "aria-label": spec.label,
    "data-focus-key": `${spec.focusKey}:range`,
    oninput: () => spec.set(range.valueAsNumber),
  });

  const number: HTMLInputElement = h("input", {
    type: "number",
    class: "slider-number",
    min,
    max,
    step,
    "aria-label": `${spec.label}, exact`,
    "data-focus-key": `${spec.focusKey}:number`,
    oninput: () => {
      const value = number.valueAsNumber;
      if (Number.isFinite(value)) spec.set(clamp(value, min, max));
    },

    // Typing is over: show what the value was clamped to
    onchange: () => void (number.value = format(spec.get())),
  });

  const checkbox: HTMLInputElement | undefined =
    auto &&
    h("input", {
      type: "checkbox",
      "data-focus-key": `${spec.focusKey}:auto`,
      onchange: (event) => {
        auto.set((event.currentTarget as HTMLInputElement).checked);
      },
    });

  const el = h(
    "div",
    { class: "slider" },
    range,
    number,
    checkbox ? h("label", { class: "slider-auto" }, checkbox, "auto") : null,
  );

  const sync = (): void => {
    const value = spec.get();
    const automatic = auto?.get() ?? false;

    range.value = String(value);
    range.disabled = automatic;
    number.disabled = automatic;

    // Don't fight the user's keystrokes
    if (document.activeElement !== number) number.value = format(value);
    if (checkbox) checkbox.checked = automatic;
  };

  return { el, sync };
}

// ---------------------------------------------------------------------
// Note
// ---------------------------------------------------------------------

/** A static line of text standing in for a control. */
export function note(text: string): Control {
  return { el: h("p", { class: "lane-note" }, text), sync: () => {} };
}
