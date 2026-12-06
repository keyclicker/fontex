/** The groups the keymap falls into, as people read them. */

import { MODES } from "../shell/shell.svelte";
import { COMMANDS } from "./commands";
import type { Scope } from "./keymap";

/** A scope with its name. */
export interface ScopeGroup {
  /** Tells the groups apart: `app`, or the modes joined by spaces. */
  key: string;
  scope: Scope;
  /** E.g. `Everywhere`, `Library`, `Compare and Characters`. */
  title: string;
}

/** The key of the group a scope falls into. */
export function scopeKey(scope: Scope): string {
  return scope === "app" ? "app" : scope.join(" ");
}

/** A scope as people read it: the modes it names, in tab order. */
function titleOf(scope: Scope): string {
  if (scope === "app") return "Everywhere";

  const labels = MODES.filter(({ id }) => scope.includes(id)).map(
    ({ label }) => label,
  );

  return labels.length > 1
    ? `${labels.slice(0, -1).join(", ")} and ${labels.at(-1)}`
    : labels[0];
}

/** Every scope the keymap uses, in the order its commands come. */
export const SCOPE_GROUPS: readonly ScopeGroup[] = [
  ...new Map(
    COMMANDS.map(({ scope }) => [
      scopeKey(scope),
      { key: scopeKey(scope), scope, title: titleOf(scope) },
    ]),
  ).values(),
];

/** The group a scope falls into. */
export function groupOf(scope: Scope): ScopeGroup {
  return SCOPE_GROUPS.find(({ key }) => key === scopeKey(scope))!;
}
