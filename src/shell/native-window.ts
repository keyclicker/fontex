/** The desktop app's window, as far as the page has a say in it. */

import { invoke } from "@tauri-apps/api/core";

import type { Theme } from "./shell.svelte";

/**
 * Put the page's theme on the frame around it. The page's own colour
 * shows wherever the page hasn't painted yet: on start, and in the
 * area a resize uncovers.
 */
export function dressWindow(theme: Theme): void {
  const colour = getComputedStyle(document.documentElement)
    .getPropertyValue("--bar")
    .trim();

  void invoke("dress_window", { theme, colour });
}
