/** The app as one object, and what takes more than one of its stores. */

import type { CompareStore, VariantId } from "../compare/compare.svelte";
import type { Fonts } from "../fonts/fonts.svelte";
import type { LibraryStore } from "../library/library.svelte";
import type { Shell } from "./shell.svelte";

/** Every store of the app. Keyboard commands work on this. */
export interface App {
  shell: Shell;
  fonts: Fonts;
  compare: CompareStore;
  library: LibraryStore;
}

/**
 * Show a family in Compare, as variant A or B. The font loads while
 * Compare opens.
 */
export function openInCompare(
  { shell, compare }: App,
  familyId: string,
  variant: VariantId,
): void {
  shell.setMode("compare");
  void compare.openFont(variant, familyId);
}
