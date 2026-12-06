/**
 * The app's keymap: every command, defined once. The dispatcher, the
 * cheat sheet, the command palette, the tooltips and the README table
 * all read this list.
 *
 * Bindings name physical keys; see `binding.ts`. Left alone on
 * purpose: the combos a browser keeps to itself, such as `Mod+1..9`,
 * `Mod+W`, `Mod+T`, `Mod+N`, `Mod+L` and `Mod+R`. A test holds that
 * line.
 */

import { tick } from "svelte";

import type { Rating } from "../catalog";
import type { AlignMode, SizeMatch } from "../inspect/align";
import {
  ABOUT_SECTION,
  type CompareMode,
  type OverlayStyle,
  type SplitDirection,
  type VariantId,
} from "../inspect/inspect.svelte";
import { type App, inspectFont } from "../shell/app";
import { focusAnchor, pressAnchor } from "../ui/anchors";
import { type Command, Keymap } from "./keymap";

// ---------------------------------------------------------------------
// Anchors
// ---------------------------------------------------------------------

/** The controls commands reach for; each carries its name here. */
export const ANCHOR = {
  sampleText: "inspect.text",
  fontPicker: { a: "inspect.font.a", b: "inspect.font.b" },
  features: { a: "inspect.features.a", b: "inspect.features.b" },
  search: "library.search",
  note: "library.note",
  lists: "library.lists",
} as const;

// ---------------------------------------------------------------------
// What commands do
// ---------------------------------------------------------------------

type Run = (app: App) => void | Promise<void>;
type Check = (app: App) => boolean;

// A big nudge is this many small ones
const BIG = 10;

// One nudge of the weight axis
const WEIGHT_STEP = 10;

/** Compare A and B one way, or stop comparing when they are already. */
const toggleCompare =
  (mode: CompareMode): Run =>
  ({ inspect }) =>
    inspect.setCompare(inspect.state.compare === mode ? "off" : mode);

const split =
  (direction: SplitDirection): Run =>
  ({ inspect }) => {
    inspect.setSplit(direction);
    inspect.setCompare("split");
  };

const overlay =
  (style: OverlayStyle): Run =>
  ({ inspect }) => {
    inspect.setOverlay(style);
    inspect.setCompare("overlay");
  };

const align =
  (mode: AlignMode): Run =>
  ({ inspect }) =>
    inspect.setAlign(mode);

/** A and B lie on top of each other: one can show alone. */
const overlaid: Check = ({ inspect }) => inspect.state.compare === "overlay";

/** A and B both show their text: there is something to align. */
const aligns: Check = ({ inspect }) =>
  inspect.comparing && inspect.state.content === "text";

// The order the size matching key steps through
const MATCHES: readonly SizeMatch[] = ["off", "x-height", "cap-height"];

/** Match the size by the next height, or by none after the last. */
const nextMatch: Run = ({ inspect }) => {
  const at = MATCHES.indexOf(inspect.state.match);

  inspect.setMatch(MATCHES[(at + 1) % MATCHES.length]);
};

/** Open a variant's font picker. B gets a font knob of its own first. */
const pickFont =
  (id: VariantId): Run =>
  async ({ inspect }) => {
    if (id === "b") {
      inspect.separateFont();
      await tick();
    }

    await pressAnchor(ANCHOR.fontPicker[id]);
  };

/** Put the text back on the stage, then the caret in its field. */
const editText: Run = async ({ inspect }) => {
  inspect.setContent("text");
  await tick();

  await focusAnchor(ANCHOR.sampleText);
};

/**
 * Open the About section, or close it when it shows. Hidden along
 * with the inspector, it counts as closed.
 */
const toggleAbout: Run = ({ shell, inspect }) => {
  const shows =
    shell.state.inspector && !inspect.state.collapsed[ABOUT_SECTION];

  shell.setInspector(true);
  inspect.setCollapsed(ABOUT_SECTION, shows);
};

const nudgeSize =
  (step: number): Run =>
  ({ inspect }) =>
    inspect.nudgeSize(step);

const nudgeWeight =
  (steps: number): Run =>
  ({ inspect }) =>
    inspect.nudgeAxis("wght", steps * WEIGHT_STEP);

const hasWeight: Check = ({ inspect }) => inspect.axisTags.includes("wght");

/** Move the Library selection; a page is as many rows as show. */
const select =
  (rows: (page: number) => number): Run =>
  ({ library }) =>
    library.step(rows(library.page));

const hasSelection: Check = ({ library }) => !!library.selected;

const rate =
  (rating: Rating): Run =>
  ({ library }) =>
    library.rate(library.state.selected, rating);

const inspectAs =
  (variant: VariantId): Run =>
  (app) =>
    inspectFont(app, app.library.state.selected, variant);

const nudgePreview =
  (step: number): Run =>
  ({ library }) =>
    library.setPreviewSize(library.state.previewSize + step);

// One nudge of the preview weight: the weight scale's hundreds
const PREVIEW_WEIGHT_STEP = 100;

const nudgePreviewWeight =
  (steps: number): Run =>
  ({ library }) =>
    library.setPreviewWeight(
      library.state.previewStyle.weight + steps * PREVIEW_WEIGHT_STEP,
    );

// ---------------------------------------------------------------------
// The keymap
// ---------------------------------------------------------------------

export const COMMANDS = [
  // --- Everywhere ----------------------------------------------------

  {
    id: "app.library",
    title: "Open Library",
    keys: ["Q"],
    scope: "app",
    run: ({ shell }) => shell.setMode("library"),
  },
  {
    id: "app.inspect",
    title: "Open Inspect",
    keys: ["W"],
    scope: "app",
    run: ({ shell }) => shell.setMode("inspect"),
  },
  {
    id: "app.inspector",
    title: "Show or hide the inspector",
    keys: ["Shift+I"],
    scope: "app",
    run: ({ shell }) => shell.toggleInspector(),
  },
  {
    id: "app.theme",
    title: "Switch between the light and dark theme",
    keys: ["Shift+T"],
    scope: "app",
    run: ({ shell }) => shell.toggleTheme(),
  },
  {
    id: "app.palette",
    title: "Find a command",
    keys: ["Mod+K"],
    scope: "app",
    inDialogs: true,
    run: ({ shell }) => shell.toggleDialog("palette"),
  },
  {
    id: "app.shortcuts",
    title: "Show the keyboard shortcuts",
    keys: ["Shift+/"],
    scope: "app",
    inDialogs: true,
    run: ({ shell }) => shell.toggleDialog("shortcuts"),
  },

  // --- Library -------------------------------------------------------

  {
    id: "library.search",
    title: "Search the fonts",
    keys: ["/", "Mod+F"],
    scope: "library",
    run: () => void focusAnchor(ANCHOR.search),
  },
  {
    id: "library.next",
    title: "Select the next font",
    keys: ["ArrowDown"],
    scope: "library",
    repeat: true,
    run: select(() => 1),
  },
  {
    id: "library.previous",
    title: "Select the previous font",
    keys: ["ArrowUp"],
    scope: "library",
    repeat: true,
    run: select(() => -1),
  },
  {
    id: "library.page-down",
    title: "Select a screen further down",
    keys: ["PageDown"],
    scope: "library",
    repeat: true,
    run: select((page) => page),
  },
  {
    id: "library.page-up",
    title: "Select a screen further up",
    keys: ["PageUp"],
    scope: "library",
    repeat: true,
    run: select((page) => -page),
  },
  {
    id: "library.first",
    title: "Select the first font",
    keys: ["Home"],
    scope: "library",
    run: select(() => -Infinity),
  },
  {
    id: "library.last",
    title: "Select the last font",
    keys: ["End"],
    scope: "library",
    run: select(() => Infinity),
  },
  {
    id: "library.rate-1",
    title: "Give the font 1 star",
    keys: ["1"],
    scope: "library",
    enabled: hasSelection,
    run: rate(1),
  },
  {
    id: "library.rate-2",
    title: "Give the font 2 stars",
    keys: ["2"],
    scope: "library",
    enabled: hasSelection,
    run: rate(2),
  },
  {
    id: "library.rate-3",
    title: "Give the font 3 stars",
    keys: ["3"],
    scope: "library",
    enabled: hasSelection,
    run: rate(3),
  },
  {
    id: "library.rate-4",
    title: "Give the font 4 stars",
    keys: ["4"],
    scope: "library",
    enabled: hasSelection,
    run: rate(4),
  },
  {
    id: "library.rate-5",
    title: "Give the font 5 stars",
    keys: ["5"],
    scope: "library",
    enabled: hasSelection,
    run: rate(5),
  },
  {
    id: "library.rate-0",
    title: "Clear the font's rating",
    keys: ["0"],
    scope: "library",
    enabled: hasSelection,
    run: rate(0),
  },
  {
    id: "library.note",
    title: "Edit the note",
    keys: ["N"],
    scope: "library",
    enabled: hasSelection,
    run: () => void focusAnchor(ANCHOR.note),
  },
  {
    id: "library.lists",
    title: "Add the font to a list",
    keys: ["L"],
    scope: "library",
    enabled: hasSelection,
    run: () => void focusAnchor(ANCHOR.lists),
  },
  {
    id: "library.inspect-a",
    title: "Inspect the font as A",
    keys: ["A"],
    scope: "library",
    enabled: hasSelection,
    run: inspectAs("a"),
  },
  {
    id: "library.inspect-b",
    title: "Inspect the font as B",
    keys: ["B"],
    scope: "library",
    enabled: hasSelection,
    run: inspectAs("b"),
  },
  {
    id: "library.pin",
    title: "Pin the font, or unpin it",
    keys: ["P"],
    scope: "library",
    enabled: hasSelection,
    run: ({ library }) => library.togglePin(library.state.selected),
  },
  {
    id: "library.unpin-all",
    title: "Unpin every font",
    keys: ["Shift+P"],
    scope: "library",
    enabled: ({ library }) => library.state.pins.length > 0,
    run: ({ library }) => library.clearPins(),
  },
  {
    id: "library.variable",
    title: "Variable fonts only, on or off",
    keys: ["V"],
    scope: "library",
    run: ({ library }) =>
      library.setFilter(
        "variable",
        library.state.filters.variable ? undefined : true,
      ),
  },
  {
    id: "library.clear-filters",
    title: "Clear the search and every filter",
    keys: ["Shift+Backspace"],
    scope: "library",
    enabled: ({ library }) => library.filtered,
    run: ({ library }) => library.clearFilters(),
  },
  {
    id: "library.preview-smaller",
    title: "Preview smaller",
    keys: ["["],
    scope: "library",
    repeat: true,
    run: nudgePreview(-1),
  },
  {
    id: "library.preview-larger",
    title: "Preview larger",
    keys: ["]"],
    scope: "library",
    repeat: true,
    run: nudgePreview(1),
  },
  {
    id: "library.preview-smaller-big",
    title: `Preview smaller by ${BIG}`,
    keys: ["Shift+["],
    scope: "library",
    repeat: true,
    run: nudgePreview(-BIG),
  },
  {
    id: "library.preview-larger-big",
    title: `Preview larger by ${BIG}`,
    keys: ["Shift+]"],
    scope: "library",
    repeat: true,
    run: nudgePreview(BIG),
  },
  {
    id: "library.lighter",
    title: "Preview lighter",
    keys: ["-"],
    scope: "library",
    repeat: true,
    run: nudgePreviewWeight(-1),
  },
  {
    id: "library.bolder",
    title: "Preview bolder",
    keys: ["="],
    scope: "library",
    repeat: true,
    run: nudgePreviewWeight(1),
  },
  {
    id: "library.italic",
    title: "Preview in italic, on or off",
    keys: ["I"],
    scope: "library",
    run: ({ library }) =>
      library.setPreviewItalic(!library.state.previewStyle.italic),
  },

  // --- Inspect -------------------------------------------------------

  {
    id: "inspect.split",
    title: "Split view, on or off",
    keys: ["S"],
    scope: "inspect",
    run: toggleCompare("split"),
  },
  {
    id: "inspect.columns",
    title: "Split into columns",
    keys: ["C"],
    scope: "inspect",
    run: split("columns"),
  },
  {
    id: "inspect.rows",
    title: "Split into rows",
    keys: ["R"],
    scope: "inspect",
    run: split("rows"),
  },
  {
    id: "inspect.overlay",
    title: "Overlay, on or off",
    keys: ["O"],
    scope: "inspect",
    run: toggleCompare("overlay"),
  },
  {
    id: "inspect.tint",
    title: "Overlay as tint",
    keys: ["T"],
    scope: "inspect",
    run: overlay("tint"),
  },
  {
    id: "inspect.difference",
    title: "Overlay as difference",
    keys: ["D"],
    scope: "inspect",
    run: overlay("difference"),
  },
  {
    id: "inspect.solo-a",
    title: "A alone, or the overlay again",
    keys: ["Z"],
    scope: "inspect",
    enabled: overlaid,
    run: ({ inspect }) => inspect.toggleSolo("a"),
  },
  {
    id: "inspect.solo-b",
    title: "B alone, or the overlay again",
    keys: ["X"],
    scope: "inspect",
    enabled: overlaid,
    run: ({ inspect }) => inspect.toggleSolo("b"),
  },
  {
    id: "inspect.swap",
    title: "Swap A and B",
    keys: ["Shift+X"],
    scope: "inspect",
    enabled: ({ inspect }) => inspect.swappable,
    run: ({ inspect }) => inspect.swap(),
  },
  {
    id: "inspect.align-natural",
    title: "Align naturally, each on its own",
    keys: ["1"],
    scope: "inspect",
    enabled: aligns,
    run: align("natural"),
  },
  {
    id: "inspect.align-lines",
    title: "Align by lines",
    keys: ["2"],
    scope: "inspect",
    enabled: aligns,
    run: align("lines"),
  },
  {
    id: "inspect.align-words",
    title: "Align by words",
    keys: ["3"],
    scope: "inspect",
    enabled: aligns,
    run: align("words"),
  },
  {
    id: "inspect.align-letters",
    title: "Align by letters",
    keys: ["4"],
    scope: "inspect",
    enabled: aligns,
    run: align("letters"),
  },
  {
    id: "inspect.match",
    title: "Match B's size to A: off, x-height, cap height",
    keys: ["M"],
    scope: "inspect",
    enabled: ({ inspect }) => inspect.comparing,
    run: nextMatch,
  },
  {
    id: "inspect.font-a",
    title: "Pick the font of A",
    keys: ["A"],
    scope: "inspect",
    run: pickFont("a"),
  },
  {
    id: "inspect.font-b",
    title: "Pick the font of B",
    keys: ["B"],
    scope: "inspect",
    run: pickFont("b"),
  },
  {
    id: "inspect.text",
    title: "Edit the sample text",
    keys: ["E"],
    scope: "inspect",
    run: editText,
  },
  {
    id: "inspect.characters",
    title: "Show the characters, or the text",
    keys: ["G"],
    scope: "inspect",
    run: ({ inspect }) =>
      inspect.setContent(
        inspect.state.content === "text" ? "characters" : "text",
      ),
  },
  {
    id: "inspect.coverage",
    title: "Filter the characters: all, both, only A, only B",
    keys: ["Shift+G"],
    scope: "inspect",
    enabled: ({ inspect }) =>
      inspect.state.content === "characters" && inspect.filtersCharacters,
    run: ({ inspect }) => inspect.cycleCharacters(),
  },
  {
    id: "inspect.features",
    title: "Find a feature of A's font",
    keys: ["Shift+F"],
    scope: "inspect",
    run: () => void focusAnchor(ANCHOR.features.a, "start"),
  },
  {
    id: "inspect.about",
    title: "About the font, open or closed",
    keys: ["I"],
    scope: "inspect",
    run: toggleAbout,
  },
  {
    id: "inspect.smaller",
    title: "Size down",
    keys: ["["],
    scope: "inspect",
    repeat: true,
    run: nudgeSize(-1),
  },
  {
    id: "inspect.larger",
    title: "Size up",
    keys: ["]"],
    scope: "inspect",
    repeat: true,
    run: nudgeSize(1),
  },
  {
    id: "inspect.smaller-big",
    title: `Size down by ${BIG}`,
    keys: ["Shift+["],
    scope: "inspect",
    repeat: true,
    run: nudgeSize(-BIG),
  },
  {
    id: "inspect.larger-big",
    title: `Size up by ${BIG}`,
    keys: ["Shift+]"],
    scope: "inspect",
    repeat: true,
    run: nudgeSize(BIG),
  },
  {
    id: "inspect.lighter",
    title: "Weight down",
    keys: ["-"],
    scope: "inspect",
    repeat: true,
    enabled: hasWeight,
    run: nudgeWeight(-1),
  },
  {
    id: "inspect.bolder",
    title: "Weight up",
    keys: ["="],
    scope: "inspect",
    repeat: true,
    enabled: hasWeight,
    run: nudgeWeight(1),
  },
  {
    id: "inspect.lighter-big",
    title: `Weight down by ${BIG * WEIGHT_STEP}`,
    keys: ["Shift+-"],
    scope: "inspect",
    repeat: true,
    enabled: hasWeight,
    run: nudgeWeight(-BIG),
  },
  {
    id: "inspect.bolder-big",
    title: `Weight up by ${BIG * WEIGHT_STEP}`,
    keys: ["Shift+="],
    scope: "inspect",
    repeat: true,
    enabled: hasWeight,
    run: nudgeWeight(BIG),
  },
] as const satisfies readonly Command<App>[];

/** The id of a command of the app. */
export type CommandId = (typeof COMMANDS)[number]["id"];

export const KEYMAP = new Keymap<App, CommandId>(COMMANDS);

/**
 * A command's shortcut, spelled for this platform, to show beside the
 * control that does the same: `X`, or `⌘K` on macOS.
 */
export function shortcut(id: CommandId): string | undefined {
  return KEYMAP.label(id);
}

/** The shortcut that gives the selected font a rating, or clears it. */
export function ratingShortcut(rating: Rating): string | undefined {
  return shortcut(`library.rate-${rating}`);
}
