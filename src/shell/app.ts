/** The app as one object, and what takes more than one of its stores. */

import type { Fonts } from "../fonts/fonts.svelte";
import type { InspectStore } from "../inspect/inspect.svelte";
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
 * Show a family in Font, on the selected layer: on a first layer while
 * there is none. The font loads while Font opens.
 */
export function openFont({ shell, inspect }: App, familyId: string): void {
  shell.setMode("font");
  void inspect.openFont(familyId);
}

/**
 * Add a font file as a layer and show it: in Font from the Library, in
 * place from a mode that shows the layers already.
 */
export function openFile({ shell, inspect }: App, file: File): void {
  if (!shell.inspectMode) shell.setMode("font");

  void inspect.addFontFile(file);
}
