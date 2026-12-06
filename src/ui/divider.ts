/** The line between panel and stage: drag it to resize the panel. */

import { PANEL_LIMITS, type Store } from "../state";
import { h } from "./dom";

// How far an arrow key moves the divider, in CSS px
const KEY_STEP = 16;

/** Build the divider and keep its ARIA value in step with the store. */
export function createDivider(store: Store): HTMLElement {
  /** The panel width that puts the divider under the pointer. */
  const widthAt = (event: PointerEvent): number => {
    const viewport = document.documentElement.clientWidth;
    const docked = store.state.panelSide;

    return docked === "left" ? event.clientX : viewport - event.clientX;
  };

  /** Move the divider by `steps` key presses, rightwards if positive. */
  const nudge = (steps: number): void => {
    const outwards = store.state.panelSide === "left" ? steps : -steps;

    store.setPanelWidth(store.state.panelWidth + outwards * KEY_STEP);
  };

  const el = h("div", {
    class: "divider",
    role: "separator",
    tabindex: 0,
    title: "Drag to resize the panel",
    "aria-label": "Panel width",
    "aria-orientation": "vertical",
    "aria-valuemin": PANEL_LIMITS.min,
    "aria-valuemax": PANEL_LIMITS.max,

    onpointerdown: (event) => {
      const { button, pointerId } = event as PointerEvent;
      if (button !== 0) return;

      // The capture ends by itself when the pointer goes up
      el.setPointerCapture(pointerId);
      event.preventDefault();
    },

    onpointermove: (event) => {
      const pointer = event as PointerEvent;
      if (!el.hasPointerCapture(pointer.pointerId)) return;

      store.setPanelWidth(widthAt(pointer));
    },

    onkeydown: (event) => {
      const { key } = event as KeyboardEvent;
      if (key !== "ArrowLeft" && key !== "ArrowRight") return;

      event.preventDefault();
      nudge(key === "ArrowRight" ? 1 : -1);
    },
  });

  const sync = (): void => {
    el.setAttribute("aria-valuenow", String(store.state.panelWidth));
  };

  store.subscribe(sync);
  sync();

  return el;
}
