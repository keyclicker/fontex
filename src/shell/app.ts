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
 * Show a family on its own in Specimen, as variant A. The font loads
 * while Specimen opens.
 */
export function openSpecimen({ shell, inspect }: App, familyId: string): void {
  shell.setMode("specimen");
  inspect.setSpecimen("a");
  void inspect.openFont("a", familyId);
}

/**
 * Hold a family against the other variant in Versus, as A or B. The
 * font loads while Versus opens.
 */
export function openVersus(
  { shell, inspect }: App,
  familyId: string,
  variant: VariantId,
): void {
  shell.setMode("versus");
  void inspect.openFont(variant, familyId);
}

/**
 * Add a font file and show it on A: in Specimen from the Library, in
 * place from a mode that shows A already.
 */
export function openFile({ shell, inspect }: App, file: File): void {
  if (!shell.inspectMode) shell.setMode("specimen");
  if (shell.inspectMode === "specimen") inspect.setSpecimen("a");

  void inspect.addFontFile(file);
}
