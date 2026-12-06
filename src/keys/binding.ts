/**
 * Key bindings as text, e.g. `X`, `Shift+/` or `Mod+K`: parsing,
 * matching against a key press, and the names a platform shows.
 *
 * A binding names a physical key, the one a US keyboard labels so. It
 * keeps working when the layout types something else there: `X` is the
 * key that types `ч` on a Ukrainian layout.
 */

// ---------------------------------------------------------------------
// Model
// ---------------------------------------------------------------------

/** A parsed binding. */
export interface Binding {
  /** `KeyboardEvent.code` of the key, e.g. `KeyX` or `BracketLeft`. */
  code: string;
  /** `Cmd` on macOS, `Ctrl` elsewhere. */
  mod: boolean;
  alt: boolean;
  shift: boolean;
}

/** What matching reads of a key press; a `KeyboardEvent` fits. */
export interface KeyStroke {
  code: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

// Punctuation as a US keyboard labels it → `KeyboardEvent.code`
const PUNCTUATION: Record<string, string> = {
  "[": "BracketLeft",
  "]": "BracketRight",
  "/": "Slash",
  "\\": "Backslash",
  ",": "Comma",
  ".": "Period",
  ";": "Semicolon",
  "'": "Quote",
  "`": "Backquote",
  "-": "Minus",
  "=": "Equal",
};

// Keys bound by their `KeyboardEvent.code` → what a key cap shows
const NAMED: Record<string, string> = {
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
  PageUp: "PgUp",
  PageDown: "PgDn",
  Home: "Home",
  End: "End",
  Enter: "Enter",
  Escape: "Esc",
  Space: "Space",
  Tab: "Tab",
  Backspace: "Backspace",
  Delete: "Delete",
};

// A shifted key better known by the character it types
const SHIFTED: Record<string, string> = { Slash: "?" };

// ---------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------

/**
 * Parse a binding.
 *
 * @param text - Modifiers, then one key, joined by `+`. Modifiers are
 *   `Mod`, `Alt` and `Shift`. The key is a letter, a digit, a
 *   punctuation mark of the US layout, or a named key such as
 *   `ArrowUp`.
 * @throws On an unknown modifier or key: a typo in the keymap should
 *   not ship as a dead shortcut.
 */
export function parseBinding(text: string): Binding {
  const parts = text.split("+");
  const key = parts.pop() ?? "";

  const binding: Binding = {
    code: codeOf(key),
    mod: false,
    alt: false,
    shift: false,
  };

  for (const part of parts) {
    if (part === "Mod") binding.mod = true;
    else if (part === "Alt") binding.alt = true;
    else if (part === "Shift") binding.shift = true;
    else throw new Error(`Unknown modifier "${part}" in "${text}"`);
  }

  return binding;
}

function codeOf(key: string): string {
  if (/^[A-Z]$/.test(key)) return `Key${key}`;
  if (/^[0-9]$/.test(key)) return `Digit${key}`;

  if (key in PUNCTUATION) return PUNCTUATION[key];
  if (key in NAMED) return key;

  throw new Error(`Unknown key "${key}"`);
}

// ---------------------------------------------------------------------
// Matching
// ---------------------------------------------------------------------

/**
 * Whether a key press is exactly this binding: its key, and its
 * modifiers and no others.
 *
 * @param mac - Read `Mod` as `Cmd`, not `Ctrl`.
 */
export function matches(
  binding: Binding,
  stroke: KeyStroke,
  mac: boolean,
): boolean {
  const mod = mac ? stroke.metaKey : stroke.ctrlKey;
  const other = mac ? stroke.ctrlKey : stroke.metaKey;

  return (
    stroke.code === binding.code &&
    mod === binding.mod &&
    !other &&
    stroke.altKey === binding.alt &&
    stroke.shiftKey === binding.shift
  );
}

/** Whether two bindings are the same key press. */
export function sameBinding(a: Binding, b: Binding): boolean {
  return (
    a.code === b.code &&
    a.mod === b.mod &&
    a.alt === b.alt &&
    a.shift === b.shift
  );
}

// ---------------------------------------------------------------------
// Display
// ---------------------------------------------------------------------

/** Whether this is an Apple platform, where `Mod` is `Cmd`. */
export const IS_MAC =
  typeof navigator !== "undefined" &&
  /Mac|iPhone|iPad|iPod/.test(navigator.platform);

/**
 * The key caps of a binding, modifiers first, in the platform's order
 * and spelling: `["⇧", "⌘", "K"]` on macOS, `["Ctrl", "Shift", "K"]`
 * elsewhere.
 */
export function keyCaps(binding: Binding, mac: boolean): string[] {
  const shifted = binding.shift ? SHIFTED[binding.code] : undefined;
  const shift = binding.shift && !shifted;

  const key = shifted ?? keyName(binding.code);

  if (mac) {
    return [
      ...(binding.alt ? ["⌥"] : []),
      ...(shift ? ["⇧"] : []),
      ...(binding.mod ? ["⌘"] : []),
      key,
    ];
  }

  return [
    ...(binding.mod ? ["Ctrl"] : []),
    ...(binding.alt ? ["Alt"] : []),
    ...(shift ? ["Shift"] : []),
    key,
  ];
}

/** A binding in one piece: `⇧⌘K` on macOS, `Ctrl+Shift+K` elsewhere. */
export function keyLabel(binding: Binding, mac: boolean): string {
  return keyCaps(binding, mac).join(mac ? "" : "+");
}

function keyName(code: string): string {
  if (code in NAMED) return NAMED[code];

  const mark = Object.keys(PUNCTUATION).find(
    (key) => PUNCTUATION[key] === code,
  );

  // What is left is `KeyX` or `Digit1`
  return mark ?? code.replace(/^(Key|Digit)/, "");
}
