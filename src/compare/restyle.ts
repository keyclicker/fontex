/**
 * Writes that wait for the frame: change-only inline styles, and text,
 * for elements whose every write would lay the sample out again.
 */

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

// What the next frame writes, and what runs just before it does
const pending = new Map<HTMLElement, Record<string, string>>();
const texts = new Map<HTMLElement, string>();
const leaders = new Set<() => void>();

let frame = 0;

/** Let the leaders measure and write, then write the frame's styles. */
function flush(): void {
  frame = 0;

  const runs = [...leaders];
  leaders.clear();

  for (const run of runs) run();

  for (const [el, style] of pending) restyle(el, style);
  pending.clear();

  for (const [el, text] of texts) el.textContent = text;
  texts.clear();
}

function schedule(): void {
  frame ||= requestAnimationFrame(flush);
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

    // A newer style takes the frame over
    pending.set(el, next);
    schedule();

    return () => pending.delete(el);
  };
}

/**
 * Keep an element's text in step with reactive state, written in the
 * frame of the {@link styled} writes: one layout takes both. The first
 * write is immediate.
 *
 * @param text - Reads the state; returns the element's whole text.
 *
 * @example
 * <span {@attach written(() => `${size}px`)}></span>
 */
export function written(text: () => string): Attachment<HTMLElement> {
  return (el) => {
    // Read here: a change of the state it reads runs this again
    const next = text();

    if (!el.firstChild) {
      el.textContent = next;
      return;
    }

    texts.set(el, next);
    schedule();

    return () => texts.delete(el);
  };
}

/**
 * Run `lead` once in the next frame, before any {@link styled} write
 * of that frame. Layout is still clean then: a measurement is cheap,
 * and what it leads to is laid out once, together with those writes.
 * Asking again before it ran changes nothing.
 */
export function beforeStyles(lead: () => void): void {
  leaders.add(lead);
  schedule();
}
