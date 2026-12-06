/** The app as one object, and what takes more than one of its stores. */

import type { Fonts } from "../fonts/fonts.svelte";
import type { InspectStore, VariantId } from "../inspect/inspect.svelte";
import type { LibraryStore } from "../library/library.svelte";
import type { Shell } from "./shell.svelte";

/** Every store of the app. Keyboard commands work on this. */
export interface App {
  shell: Shell;
  fonts: Fonts;
  inspect: InspectStore;
  library: LibraryStore;
}

/**
 * Show a family in Inspect, as variant A or B. The font loads while
 * Inspect opens.
 */
export function inspectFont(
  { shell, inspect }: App,
  familyId: string,
  variant: VariantId,
): void {
  shell.setMode("inspect");
  void inspect.openFont(variant, familyId);
}
