/**
 * Anchors: names by which code far from a control can reach it, as a
 * keyboard command does. The control, or a box around it, carries the
 * name in `data-anchor`; the kit's fields and pickers take it as their
 * `anchor` prop.
 */

import { tick } from "svelte";

/**
 * The event an anchored control sends, bubbling, before it is used. A
 * box that may be hiding it, such as a collapsed `PanelSection`, opens
 * on it.
 */
export const REVEAL = "reveal";

// What can take the focus inside an anchored box
const FOCUSABLE =
  "button:enabled, input:enabled, textarea:enabled, select:enabled, " +
  "[tabindex]:not([tabindex='-1'])";

/**
 * The control an anchor names: itself, or the first one inside it.
 * It is brought into the open first.
 */
async function reveal(name: string): Promise<HTMLElement | null> {
  const el = document.querySelector<HTMLElement>(`[data-anchor="${name}"]`);

  const control = el?.matches(FOCUSABLE) ? el : el?.querySelector(FOCUSABLE);
  if (!(control instanceof HTMLElement)) return null;

  control.dispatchEvent(new CustomEvent(REVEAL, { bubbles: true }));
  await tick();

  return control;
}

/**
 * Put the focus on an anchored control. A one-line field gets its
 * text selected, ready to be replaced; a text area gets the caret at
 * the end, ready to go on.
 *
 * @param align - `start` also scrolls the anchor to the top of its
 *   scroller, for a control that heads a long list.
 * @returns Whether the control was there to take it.
 */
export async function focusAnchor(
  name: string,
  align: "nearest" | "start" = "nearest",
): Promise<boolean> {
  const control = await reveal(name);
  if (!control) return false;

  control.focus();
  control.closest("[data-anchor]")?.scrollIntoView({ block: align });

  if (control instanceof HTMLInputElement) control.select();

  if (control instanceof HTMLTextAreaElement) {
    const end = control.value.length;

    control.setSelectionRange(end, end);
  }

  return true;
}

/**
 * Press an anchored control, as a click would.
 *
 * @returns Whether the control was there to press.
 */
export async function pressAnchor(name: string): Promise<boolean> {
  const control = await reveal(name);
  if (!control) return false;

  control.click();

  return true;
}
