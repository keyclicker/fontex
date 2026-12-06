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
import type { AlignMode, SizeMatch } from "../compare/align";
import {
  ABOUT_SECTION,
  type CompareMode,
  type OverlayStyle,
  type SplitDirection,
  type VariantId,
} from "../compare/compare.svelte";
import { type App, openInCompare } from "../shell/app";
import { focusAnchor, pressAnchor } from "../ui/anchors";
import { type Command, Keymap } from "./keymap";

// ---------------------------------------------------------------------
// Anchors
// ---------------------------------------------------------------------

/** The controls commands reach for; each carries its name here. */
export const ANCHOR = {
  sampleText: "compare.text",
  fontPicker: { a: "compare.font.a", b: "compare.font.b" },
  features: "compare.features",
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

/** Switch a compare mode on, or off when it is on already. */
const toggleCompare =
  (mode: CompareMode): Run =>
  ({ compare }) =>
    compare.setCompare(compare.state.compare === mode ? "off" : mode);

const split =
  (direction: SplitDirection): Run =>
  ({ compare }) => {
    compare.setSplit(direction);
    compare.setCompare("split");
  };

const overlay =
  (style: OverlayStyle): Run =>
  ({ compare }) => {
    compare.setOverlay(style);
    compare.setCompare("overlay");
  };

const align =
  (mode: AlignMode): Run =>
  ({ compare }) =>
    compare.setAlign(mode);

/** A and B both show their text: there is something to align. */
const aligns: Check = ({ compare }) =>
  compare.comparing && compare.state.content === "text";

// The order the size matching key steps through
const MATCHES: readonly SizeMatch[] = ["off", "x-height", "cap-height"];

/** Match the size by the next height, or by none after the last. */
const nextMatch: Run = ({ compare }) => {
  const at = MATCHES.indexOf(compare.state.match);

  compare.setMatch(MATCHES[(at + 1) % MATCHES.length]);
};

/** Open a variant's font picker. B gets a font knob of its own first. */
const pickFont =
  (id: VariantId): Run =>
  async ({ compare }) => {
    if (id === "b") {
      compare.separateFont();
      await tick();
    }

    await pressAnchor(ANCHOR.fontPicker[id]);
  };

/** Put the text back on the stage, then the caret in its field. */
const editText: Run = async ({ compare }) => {
  compare.setContent("text");
  await tick();

  await focusAnchor(ANCHOR.sampleText);
};

/**
 * Open the About section, or close it when it shows. Hidden along
 * with the inspector, it counts as closed.
 */
const toggleAbout: Run = ({ shell, compare }) => {
  const shows =
    shell.state.inspector && !compare.state.collapsed[ABOUT_SECTION];

  shell.setInspector(true);
  compare.setCollapsed(ABOUT_SECTION, shows);
};

const nudgeSize =
  (step: number): Run =>
  ({ compare }) =>
    compare.nudgeSize(step);

const nudgeWeight =
  (steps: number): Run =>
  ({ compare }) =>
    compare.nudgeAxis("wght", steps * WEIGHT_STEP);

const hasWeight: Check = ({ compare }) => compare.axisTags.includes("wght");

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

const compareAs =
  (variant: VariantId): Run =>
  (app) =>
    openInCompare(app, app.library.state.selected, variant);

const nudgePreview =
  (step: number): Run =>
  ({ library }) =>
    library.setPreviewSize(library.state.previewSize + step);

// ---------------------------------------------------------------------
// The keymap
// ---------------------------------------------------------------------

export const COMMANDS = [
  // --- Everywhere ----------------------------------------------------

  {
    id: "app.library",
    title: "Open Library",
    keys: ["Shift+L"],
    scope: "app",
    run: ({ shell }) => shell.setMode("library"),
  },
  {
    id: "app.compare",
    title: "Open Compare",
    keys: ["Shift+C"],
    scope: "app",
    run: ({ shell }) => shell.setMode("compare"),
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
    id: "library.compare-a",
    title: "Compare the font as A",
    keys: ["A"],
    scope: "library",
    enabled: hasSelection,
    run: compareAs("a"),
  },
  {
    id: "library.compare-b",
    title: "Compare the font as B",
    keys: ["B"],
    scope: "library",
    enabled: hasSelection,
    run: compareAs("b"),
  },
  {
    id: "library.variable",
    title: "Variable fonts only, on or off",
    keys: ["V"],
    scope: "library",
    run: ({ library }) =>
      library.setVariableOnly(!library.state.variableOnly),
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

  // --- Compare -------------------------------------------------------

  {
    id: "compare.split",
    title: "Split view, on or off",
    keys: ["S"],
    scope: "compare",
    run: toggleCompare("split"),
  },
  {
    id: "compare.columns",
    title: "Split into columns",
    keys: ["C"],
    scope: "compare",
    run: split("columns"),
  },
  {
    id: "compare.rows",
    title: "Split into rows",
    keys: ["R"],
    scope: "compare",
    run: split("rows"),
  },
  {
    id: "compare.overlay",
    title: "Overlay, on or off",
    keys: ["O"],
    scope: "compare",
    run: toggleCompare("overlay"),
  },
  {
    id: "compare.tint",
    title: "Overlay as tint",
    keys: ["T"],
    scope: "compare",
    run: overlay("tint"),
  },
  {
    id: "compare.difference",
    title: "Overlay as difference",
    keys: ["D"],
    scope: "compare",
    run: overlay("difference"),
  },
  {
    id: "compare.flip-overlay",
    title: "Overlay as flip",
    keys: ["F"],
    scope: "compare",
    run: overlay("flip"),
  },
  {
    id: "compare.flip",
    title: "Flip between A and B",
    keys: ["X"],
    scope: "compare",
    enabled: ({ compare }) => compare.view === "flip",
    run: ({ compare }) => compare.flip(),
  },
  {
    id: "compare.swap",
    title: "Swap A and B",
    keys: ["Shift+X"],
    scope: "compare",
    enabled: ({ compare }) => compare.swappable,
    run: ({ compare }) => compare.swap(),
  },
  {
    id: "compare.align-natural",
    title: "Align naturally, each on its own",
    keys: ["1"],
    scope: "compare",
    enabled: aligns,
    run: align("natural"),
  },
  {
    id: "compare.align-lines",
    title: "Align by lines",
    keys: ["2"],
    scope: "compare",
    enabled: aligns,
    run: align("lines"),
  },
  {
    id: "compare.align-words",
    title: "Align by words",
    keys: ["3"],
    scope: "compare",
    enabled: aligns,
    run: align("words"),
  },
  {
    id: "compare.align-letters",
    title: "Align by letters",
    keys: ["4"],
    scope: "compare",
    enabled: aligns,
    run: align("letters"),
  },
  {
    id: "compare.match",
    title: "Match B's size to A: off, x-height, cap height",
    keys: ["M"],
    scope: "compare",
    enabled: ({ compare }) => compare.comparing,
    run: nextMatch,
  },
  {
    id: "compare.font-a",
    title: "Pick the font of A",
    keys: ["A"],
    scope: "compare",
    run: pickFont("a"),
  },
  {
    id: "compare.font-b",
    title: "Pick the font of B",
    keys: ["B"],
    scope: "compare",
    run: pickFont("b"),
  },
  {
    id: "compare.text",
    title: "Edit the sample text",
    keys: ["E"],
    scope: "compare",
    run: editText,
  },
  {
    id: "compare.characters",
    title: "Show the characters, or the text",
    keys: ["G"],
    scope: "compare",
    run: ({ compare }) =>
      compare.setContent(
        compare.state.content === "text" ? "characters" : "text",
      ),
  },
  {
    id: "compare.coverage",
    title: "Filter the characters: all, both, only A, only B",
    keys: ["Shift+G"],
    scope: "compare",
    enabled: ({ compare }) =>
      compare.state.content === "characters" && compare.filtersCharacters,
    run: ({ compare }) => compare.cycleCharacters(),
  },
  {
    id: "compare.features",
    title: "Find a feature of the font",
    keys: ["Shift+F"],
    scope: "compare",
    run: () => void focusAnchor(ANCHOR.features, "start"),
  },
  {
    id: "compare.about",
    title: "About the font, open or closed",
    keys: ["I"],
    scope: "compare",
    run: toggleAbout,
  },
  {
    id: "compare.smaller",
    title: "Size down",
    keys: ["["],
    scope: "compare",
    repeat: true,
    run: nudgeSize(-1),
  },
  {
    id: "compare.larger",
    title: "Size up",
    keys: ["]"],
    scope: "compare",
    repeat: true,
    run: nudgeSize(1),
  },
  {
    id: "compare.smaller-big",
    title: `Size down by ${BIG}`,
    keys: ["Shift+["],
    scope: "compare",
    repeat: true,
    run: nudgeSize(-BIG),
  },
  {
    id: "compare.larger-big",
    title: `Size up by ${BIG}`,
    keys: ["Shift+]"],
    scope: "compare",
    repeat: true,
    run: nudgeSize(BIG),
  },
  {
    id: "compare.lighter",
    title: "Weight down",
    keys: ["-"],
    scope: "compare",
    repeat: true,
    enabled: hasWeight,
    run: nudgeWeight(-1),
  },
  {
    id: "compare.bolder",
    title: "Weight up",
    keys: ["="],
    scope: "compare",
    repeat: true,
    enabled: hasWeight,
    run: nudgeWeight(1),
  },
  {
    id: "compare.lighter-big",
    title: `Weight down by ${BIG * WEIGHT_STEP}`,
    keys: ["Shift+-"],
    scope: "compare",
    repeat: true,
    enabled: hasWeight,
    run: nudgeWeight(-BIG),
  },
  {
    id: "compare.bolder-big",
    title: `Weight up by ${BIG * WEIGHT_STEP}`,
    keys: ["Shift+="],
    scope: "compare",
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
