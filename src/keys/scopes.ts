/** The groups the keymap falls into, as people read them. */

import { MODES } from "../shell/shell.svelte";
import type { Scope } from "./keymap";

/** A scope with its name. */
export interface ScopeGroup {
  scope: Scope;
  title: string;
}

/** Every scope that has a view, in reading order: the app, then modes. */
export const SCOPE_GROUPS: readonly ScopeGroup[] = [
  { scope: "app", title: "Everywhere" },
  ...MODES.filter((mode) => mode.ready).map(({ id, label }) => ({
    scope: id,
    title: label,
  })),
];
