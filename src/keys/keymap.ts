/**
 * The keymap machinery: what a command is, and the rules that decide
 * which command a key press runs. The app's own commands are in
 * `commands.ts`.
 */

import type { ModeId } from "../shell/shell.svelte";
import {
  type Binding,
  IS_MAC,
  keyCaps,
  keyLabel,
  type KeyStroke,
  matches,
  parseBinding,
  sameBinding,
} from "./binding";

// ---------------------------------------------------------------------
// Model
// ---------------------------------------------------------------------

/** Where a command applies: everywhere, or in the modes it names. */
export type Scope = "app" | readonly ModeId[];

/** Whether a command of `scope` applies in `mode`. */
export function inScope(scope: Scope, mode: ModeId): boolean {
  return scope === "app" || scope.includes(mode);
}

/** Whether commands of two scopes can apply at the same moment. */
function overlap(a: Scope, b: Scope): boolean {
  if (a === "app" || b === "app") return true;

  return a.some((mode) => b.includes(mode));
}

/**
 * One thing the user can do from the keyboard, as plain data.
 *
 * @typeParam App - What `enabled` and `run` work on.
 */
export interface Command<App> {
  /** Stable name, e.g. `inspect.solo-b`. */
  id: string;
  /** What it does, as the cheat sheet and the palette say it. */
  title: string;
  /**
   * Default bindings, in `parseBinding` syntax. Hints show the first.
   * Without `Mod` a binding is a single key: it waits while the user
   * types.
   */
  keys: readonly string[];
  scope: Scope;
  /** Whether it can run right now. Left out: always. */
  enabled?: (app: App) => boolean;
  run: (app: App) => void | Promise<void>;
  /** Run again and again while the key is held, as a nudge should. */
  repeat?: boolean;
  /** Run even while a dialog or a popover holds the focus. */
  inDialogs?: boolean;
}

/** A command whose id is known to the type system. */
export type Identified<App, Id extends string> = Command<App> & { id: Id };

/** A key press, as the keymap reads it; a `KeyboardEvent` fits. */
export interface KeyPress extends KeyStroke {
  /** The key is held down and repeating. */
  repeat: boolean;
}

/** What the rules read of the focused element; an `Element` fits. */
export interface FocusTarget {
  tagName: string;
  /** Of an `<input>`. */
  type?: string;
  isContentEditable?: boolean;
  closest(selector: string): unknown;
}

/** The moment a key is pressed in. */
export interface Where<App> {
  app: App;
  mode: ModeId;
  /** The element with the focus, if any. */
  target: FocusTarget | null;
  /** Read `Mod` as `Cmd`, not `Ctrl`. */
  mac: boolean;
}

/** Two commands that can be active together and share a binding. */
export interface Conflict {
  ids: [string, string];
  /** The shared binding, as `keyLabel` spells it off macOS. */
  keys: string;
}

// ---------------------------------------------------------------------
// Focus rules
// ---------------------------------------------------------------------

// Boxes that own the keyboard while the focus is inside them
const FLOATING = "dialog, [popover]";

// `<input>` types that take no text
const NOT_TYPED = new Set([
  "range",
  "checkbox",
  "radio",
  "button",
  "submit",
  "reset",
  "file",
  "color",
  "image",
]);

// `<input>` types that hold one line of text
const TEXT_LINES = new Set([
  "text",
  "search",
  "url",
  "email",
  "tel",
  "password",
]);

// The keys that press a button or follow a link
const PRESS_KEYS = new Set(["Enter", "NumpadEnter", "Space"]);

// The keys that move between lines, which one line has no use for
const BETWEEN_LINES = new Set(["ArrowUp", "ArrowDown", "PageUp", "PageDown"]);

// The keys a range slider moves by
const SLIDER_KEYS = new Set([
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "PageUp",
  "PageDown",
  "Home",
  "End",
]);

/** Whether the element is in a box that owns the keyboard. */
function isFloating(target: FocusTarget): boolean {
  return !!target.closest(FLOATING);
}

/** Whether keys pressed on the element type into it. */
export function isTyping(target: FocusTarget): boolean {
  if (target.isContentEditable) return true;

  switch (target.tagName) {
    case "TEXTAREA":
    case "SELECT":
      return true;
    case "INPUT":
      return !NOT_TYPED.has(target.type ?? "text");
    default:
      return false;
  }
}

/** Whether the element is a field for one line of text. */
function isTextLine(target: FocusTarget): boolean {
  return target.tagName === "INPUT" && TEXT_LINES.has(target.type ?? "text");
}

/**
 * Whether the focused element needs a key press for itself. A field
 * takes every single key, except that one line of text lets the keys
 * that move between lines through; a slider takes the keys that move
 * it; a button or a link the keys that press it. A binding with `Mod`
 * gets through to the keymap either way.
 */
export function claims(target: FocusTarget, binding: Binding): boolean {
  if (binding.mod) return false;

  if (isTextLine(target)) return !BETWEEN_LINES.has(binding.code);
  if (isTyping(target)) return true;

  if (target.tagName === "BUTTON" || target.tagName === "A") {
    return PRESS_KEYS.has(binding.code);
  }

  const slider = target.tagName === "INPUT" && target.type === "range";

  return slider && SLIDER_KEYS.has(binding.code);
}

/**
 * Whether a key, pressed alone, ends the typing in the focused field
 * and hands the keyboard back to the keymap: Escape in any field,
 * Enter where it can't mean a new line or an open menu. In a dialog
 * or a popover the box has its own use for both.
 *
 * @param code - `KeyboardEvent.code`.
 */
export function leavesField(code: string, target: FocusTarget): boolean {
  if (!isTyping(target) || isFloating(target)) return false;
  if (code === "Escape") return true;

  const enter = code === "Enter" || code === "NumpadEnter";

  return enter && target.tagName === "INPUT";
}

// ---------------------------------------------------------------------
// Keymap
// ---------------------------------------------------------------------

/**
 * A set of commands and the lookups over it.
 *
 * @typeParam App - What the commands work on.
 * @typeParam Id - The ids of its commands, to catch a mistyped one.
 *
 * @example
 * const keymap = new Keymap(COMMANDS);
 *
 * keymap.find(event, { app, mode, target, mac: IS_MAC })?.run(app);
 * keymap.label("inspect.solo-b"); // "X"
 */
export class Keymap<App, Id extends string = string> {
  private readonly bindings = new Map<string, Binding[]>();

  /**
   * @throws If a binding doesn't parse or two commands share an id.
   */
  constructor(readonly commands: readonly Identified<App, Id>[]) {
    for (const { id, keys } of commands) {
      if (this.bindings.has(id)) throw new Error(`Duplicate command "${id}"`);

      this.bindings.set(id, keys.map(parseBinding));
    }
  }

  /** The commands of the app and of one mode, in keymap order. */
  inMode(mode: ModeId): Identified<App, Id>[] {
    return this.commands.filter(({ scope }) => inScope(scope, mode));
  }

  /**
   * The command a key press runs, if any: in scope, bound to the key,
   * not needed by the focused element, and enabled.
   */
  find(press: KeyPress, where: Where<App>): Command<App> | undefined {
    const { app, mode, target, mac } = where;

    const floating = !!target && isFloating(target);

    return this.inMode(mode).find((command) => {
      if (press.repeat && !command.repeat) return false;
      if (floating && !command.inDialogs) return false;

      const binding = this.bindings
        .get(command.id)!
        .find((candidate) => matches(candidate, press, mac));

      if (!binding || (target && claims(target, binding))) return false;

      return command.enabled?.(app) ?? true;
    });
  }

  /**
   * A command's first binding in one piece, for a tooltip: `⌘K` on
   * macOS, `Ctrl+K` elsewhere. `undefined` when it has none.
   */
  label(id: Id, mac = IS_MAC): string | undefined {
    const [first] = this.bindings.get(id)!;

    return first && keyLabel(first, mac);
  }

  /** The key caps of each of a command's bindings; see `keyCaps`. */
  caps(id: Id, mac = IS_MAC): string[][] {
    return this.bindings.get(id)!.map((binding) => keyCaps(binding, mac));
  }

  /** Every pair of commands that would fight over a key press. */
  conflicts(): Conflict[] {
    const found: Conflict[] = [];

    this.commands.forEach((a, i) => {
      for (const b of this.commands.slice(i + 1)) {
        if (!overlap(a.scope, b.scope)) continue;

        for (const binding of this.bindings.get(a.id)!) {
          const shared = this.bindings
            .get(b.id)!
            .some((other) => sameBinding(binding, other));

          if (shared) {
            found.push({ ids: [a.id, b.id], keys: keyLabel(binding, false) });
          }
        }
      }
    });

    return found;
  }
}
