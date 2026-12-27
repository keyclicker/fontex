/**
 * Tooltips: `{@attach tooltip("Show the layer")}` on any element. One
 * `Tooltip.svelte`, mounted once by the app, draws whichever is open.
 */

import type { Attachment } from "svelte/attachments";
import { on } from "svelte/events";

/** The tooltip on screen. */
export interface Tip {
  text: string;
  /** Keyboard shortcut, shown after the text. */
  keys?: string;
  /** Viewport box of the element the tip belongs to. */
  anchor: DOMRect;
}

/** Holds the open tooltip for `Tooltip.svelte` to draw. */
class Tips {
  // Raw: a tip is compared by identity, which a state proxy would break
  current: Tip | null = $state.raw(null);
}

export const tips = new Tips();

// How long the pointer rests before a tip opens
const OPEN_DELAY_MS = 500;

// After one tip closes, the next opens at once for this long
const WARM_MS = 400;

let closedAt = -Infinity;

/**
 * Show a tooltip while the pointer rests on the element, or while it
 * has keyboard focus.
 *
 * @param text - What the control does.
 * @param keys - Its keyboard shortcut, e.g. `X`.
 */
export function tooltip(text: string, keys?: string): Attachment<HTMLElement> {
  return (el) => {
    let timer = 0;
    let mine: Tip | null = null;
    let unwatch: (() => void) | undefined;

    const open = (): void => {
      mine = { text, keys, anchor: el.getBoundingClientRect() };
      tips.current = mine;

      unwatch ??= watchPage(close);
    };

    const close = (): void => {
      clearTimeout(timer);
      if (!mine) return;

      // A newer tip may already have taken over
      if (tips.current === mine) tips.current = null;

      mine = null;
      closedAt = performance.now();

      unwatch?.();
      unwatch = undefined;
    };

    const rest = (): void => {
      const warm = performance.now() - closedAt < WARM_MS;

      clearTimeout(timer);
      timer = window.setTimeout(open, warm ? 0 : OPEN_DELAY_MS);
    };

    const focus = (): void => {
      // Not on a mouse click: the pointer already says where we are
      if (el.matches(":focus-visible")) open();
    };

    const stops = [
      on(el, "pointerenter", rest),
      on(el, "pointerleave", close),
      on(el, "pointerdown", close),
      on(el, "focusin", focus),
      on(el, "focusout", close),
    ];

    return () => {
      close();
      for (const stop of stops) stop();
    };
  };
}

/**
 * Call `dismiss` when the page moves on under an open tip: a key, a
 * scroll or a resize leaves it pointing at nothing.
 *
 * @returns A function that stops watching.
 */
function watchPage(dismiss: () => void): () => void {
  const stops = [
    on(window, "keydown", dismiss),
    on(window, "scroll", dismiss, { capture: true }),
    on(window, "resize", dismiss),
  ];

  return () => {
    for (const stop of stops) stop();
  };
}
