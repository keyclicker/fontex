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
  type OverlayStyle,
  type VariantId,
} from "../inspect/inspect.svelte";
import { type App, openSpecimen, openVersus } from "../shell/app";
import { focusAnchor, pressAnchor } from "../ui/anchors";
import { type Command, Keymap, type Scope } from "./keymap";

// ---------------------------------------------------------------------
// Scopes
// ---------------------------------------------------------------------

const LIBRARY: Scope = ["library"];
const SPECIMEN: Scope = ["specimen"];
const VERSUS: Scope = ["versus"];
const GLYPHS: Scope = ["glyphs"];

// The modes that show fonts A and B
const INSPECTING: Scope = ["specimen", "versus", "glyphs"];

// The modes that show the sample text
const TEXT: Scope = ["specimen", "versus"];

// The modes that show A and B together
const COMPARING: Scope = ["versus", "glyphs"];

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

/** Split A and B, the other way round when they are split already. */
const flipSplit: Run = ({ inspect }) => {
  const { compare, split } = inspect.state;

  if (compare === "split") {
    inspect.setSplit(split === "columns" ? "rows" : "columns");
  }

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
const overlaid: Check = ({ inspect }) => inspect.overlaid;

// The order the size matching key steps through
const MATCHES: readonly SizeMatch[] = ["off", "x-height", "cap-height"];

/** Match the size by the next height, or by none after the last. */
const nextMatch: Run = ({ inspect }) => {
  const at = MATCHES.indexOf(inspect.state.match);

  inspect.setMatch(MATCHES[(at + 1) % MATCHES.length]);
};

/**
 * Open a variant's font picker: Specimen shows that variant first, B
 * gets a font knob of its own.
 */
const pickFont =
  (id: VariantId): Run =>
  async ({ inspect }) => {
    if (inspect.mode === "specimen") inspect.setSpecimen(id);
    if (id === "b") inspect.separateFont();
    await tick();

    await pressAnchor(ANCHOR.fontPicker[id]);
  };

/** Find a feature of the first variant on screen. */
const findFeature: Run = ({ inspect }) =>
  void focusAnchor(ANCHOR.features[inspect.visible[0]], "start");

const showVariant =
  (id: VariantId): Run =>
  ({ inspect }) =>
    inspect.setSpecimen(id);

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

const versusAs =
  (variant: VariantId): Run =>
  (app) =>
    openVersus(app, app.library.state.selected, variant);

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
    id: "app.specimen",
    title: "Open Specimen",
    keys: ["W"],
    scope: "app",
    run: ({ shell }) => shell.setMode("specimen"),
  },
  {
    id: "app.versus",
    title: "Open Versus",
    keys: ["E"],
    scope: "app",
    run: ({ shell }) => shell.setMode("versus"),
  },
  {
    id: "app.glyphs",
    title: "Open Glyphs",
    keys: ["R"],
    scope: "app",
    run: ({ shell }) => shell.setMode("glyphs"),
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
    scope: LIBRARY,
    run: () => void focusAnchor(ANCHOR.search),
  },
  {
    id: "library.next",
    title: "Select the next font",
    keys: ["ArrowDown"],
    scope: LIBRARY,
    repeat: true,
    run: select(() => 1),
  },
  {
    id: "library.previous",
    title: "Select the previous font",
    keys: ["ArrowUp"],
    scope: LIBRARY,
    repeat: true,
    run: select(() => -1),
  },
  {
    id: "library.page-down",
    title: "Select a screen further down",
    keys: ["PageDown"],
    scope: LIBRARY,
    repeat: true,
    run: select((page) => page),
  },
  {
    id: "library.page-up",
    title: "Select a screen further up",
    keys: ["PageUp"],
    scope: LIBRARY,
    repeat: true,
    run: select((page) => -page),
  },
  {
    id: "library.first",
    title: "Select the first font",
    keys: ["Home"],
    scope: LIBRARY,
    run: select(() => -Infinity),
  },
  {
    id: "library.last",
    title: "Select the last font",
    keys: ["End"],
    scope: LIBRARY,
    run: select(() => Infinity),
  },
  {
    id: "library.rate-1",
    title: "Give the font 1 star",
    keys: ["1"],
    scope: LIBRARY,
    enabled: hasSelection,
    run: rate(1),
  },
  {
    id: "library.rate-2",
    title: "Give the font 2 stars",
    keys: ["2"],
    scope: LIBRARY,
    enabled: hasSelection,
    run: rate(2),
  },
  {
    id: "library.rate-3",
    title: "Give the font 3 stars",
    keys: ["3"],
    scope: LIBRARY,
    enabled: hasSelection,
    run: rate(3),
  },
  {
    id: "library.rate-4",
    title: "Give the font 4 stars",
    keys: ["4"],
    scope: LIBRARY,
    enabled: hasSelection,
    run: rate(4),
  },
  {
    id: "library.rate-5",
    title: "Give the font 5 stars",
    keys: ["5"],
    scope: LIBRARY,
    enabled: hasSelection,
    run: rate(5),
  },
  {
    id: "library.rate-0",
    title: "Clear the font's rating",
    keys: ["0"],
    scope: LIBRARY,
    enabled: hasSelection,
    run: rate(0),
  },
  {
    id: "library.note",
    title: "Edit the note",
    keys: ["N"],
    scope: LIBRARY,
    enabled: hasSelection,
    run: () => void focusAnchor(ANCHOR.note),
  },
  {
    id: "library.lists",
    title: "Add the font to a list",
    keys: ["L"],
    scope: LIBRARY,
    enabled: hasSelection,
    run: () => void focusAnchor(ANCHOR.lists),
  },
  {
    id: "library.specimen",
    title: "Open the font in Specimen",
    keys: ["Enter"],
    scope: LIBRARY,
    enabled: hasSelection,
    run: (app) => openSpecimen(app, app.library.state.selected),
  },
  {
    id: "library.versus-a",
    title: "Compare the font as A, in Versus",
    keys: ["A"],
    scope: LIBRARY,
    enabled: hasSelection,
    run: versusAs("a"),
  },
  {
    id: "library.versus-b",
    title: "Compare the font as B, in Versus",
    keys: ["B"],
    scope: LIBRARY,
    enabled: hasSelection,
    run: versusAs("b"),
  },
  {
    id: "library.pin",
    title: "Pin the font, or unpin it",
    keys: ["P"],
    scope: LIBRARY,
    enabled: hasSelection,
    run: ({ library }) => library.togglePin(library.state.selected),
  },
  {
    id: "library.unpin-all",
    title: "Unpin every font",
    keys: ["Shift+P"],
    scope: LIBRARY,
    enabled: ({ library }) => library.state.pins.length > 0,
    run: ({ library }) => library.clearPins(),
  },
  {
    id: "library.variable",
    title: "Variable fonts only, on or off",
    keys: ["V"],
    scope: LIBRARY,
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
    scope: LIBRARY,
    enabled: ({ library }) => library.filtered,
    run: ({ library }) => library.clearFilters(),
  },
  {
    id: "library.preview-smaller",
    title: "Preview smaller",
    keys: ["["],
    scope: LIBRARY,
    repeat: true,
    run: nudgePreview(-1),
  },
  {
    id: "library.preview-larger",
    title: "Preview larger",
    keys: ["]"],
    scope: LIBRARY,
    repeat: true,
    run: nudgePreview(1),
  },
  {
    id: "library.preview-smaller-big",
    title: `Preview smaller by ${BIG}`,
    keys: ["Shift+["],
    scope: LIBRARY,
    repeat: true,
    run: nudgePreview(-BIG),
  },
  {
    id: "library.preview-larger-big",
    title: `Preview larger by ${BIG}`,
    keys: ["Shift+]"],
    scope: LIBRARY,
    repeat: true,
    run: nudgePreview(BIG),
  },
  {
    id: "library.lighter",
    title: "Preview lighter",
    keys: ["-"],
    scope: LIBRARY,
    repeat: true,
    run: nudgePreviewWeight(-1),
  },
  {
    id: "library.bolder",
    title: "Preview bolder",
    keys: ["="],
    scope: LIBRARY,
    repeat: true,
    run: nudgePreviewWeight(1),
  },
  {
    id: "library.italic",
    title: "Preview in italic, on or off",
    keys: ["I"],
    scope: LIBRARY,
    run: ({ library }) =>
      library.setPreviewItalic(!library.state.previewStyle.italic),
  },

  // --- Specimen, Versus and Glyphs ----------------------------------

  {
    id: "inspect.font-a",
    title: "Pick the font of A",
    keys: ["A"],
    scope: INSPECTING,
    run: pickFont("a"),
  },
  {
    id: "inspect.font-b",
    title: "Pick the font of B",
    keys: ["B"],
    scope: INSPECTING,
    run: pickFont("b"),
  },
  {
    id: "inspect.features",
    title: "Find a feature",
    keys: ["Shift+F"],
    scope: INSPECTING,
    run: findFeature,
  },
  {
    id: "inspect.smaller",
    title: "Size down",
    keys: ["["],
    scope: INSPECTING,
    repeat: true,
    run: nudgeSize(-1),
  },
  {
    id: "inspect.larger",
    title: "Size up",
    keys: ["]"],
    scope: INSPECTING,
    repeat: true,
    run: nudgeSize(1),
  },
  {
    id: "inspect.smaller-big",
    title: `Size down by ${BIG}`,
    keys: ["Shift+["],
    scope: INSPECTING,
    repeat: true,
    run: nudgeSize(-BIG),
  },
  {
    id: "inspect.larger-big",
    title: `Size up by ${BIG}`,
    keys: ["Shift+]"],
    scope: INSPECTING,
    repeat: true,
    run: nudgeSize(BIG),
  },
  {
    id: "inspect.lighter",
    title: "Weight down",
    keys: ["-"],
    scope: INSPECTING,
    repeat: true,
    enabled: hasWeight,
    run: nudgeWeight(-1),
  },
  {
    id: "inspect.bolder",
    title: "Weight up",
    keys: ["="],
    scope: INSPECTING,
    repeat: true,
    enabled: hasWeight,
    run: nudgeWeight(1),
  },
  {
    id: "inspect.lighter-big",
    title: `Weight down by ${BIG * WEIGHT_STEP}`,
    keys: ["Shift+-"],
    scope: INSPECTING,
    repeat: true,
    enabled: hasWeight,
    run: nudgeWeight(-BIG),
  },
  {
    id: "inspect.bolder-big",
    title: `Weight up by ${BIG * WEIGHT_STEP}`,
    keys: ["Shift+="],
    scope: INSPECTING,
    repeat: true,
    enabled: hasWeight,
    run: nudgeWeight(BIG),
  },

  // --- Specimen ------------------------------------------------------

  {
    id: "inspect.show-a",
    title: "Show A",
    keys: ["Z"],
    scope: SPECIMEN,
    run: showVariant("a"),
  },
  {
    id: "inspect.show-b",
    title: "Show B",
    keys: ["X"],
    scope: SPECIMEN,
    run: showVariant("b"),
  },

  // --- Specimen and Versus -------------------------------------------

  {
    id: "inspect.text",
    title: "Edit the sample text",
    keys: ["Shift+E"],
    scope: TEXT,
    run: () => void focusAnchor(ANCHOR.sampleText),
  },
  {
    id: "inspect.about",
    title: "About the font, open or closed",
    keys: ["I"],
    scope: TEXT,
    run: toggleAbout,
  },

  // --- Versus and Glyphs ---------------------------------------------

  {
    id: "inspect.split",
    title: "Split A and B",
    keys: ["S"],
    scope: COMPARING,
    run: ({ inspect }) => inspect.setCompare("split"),
  },
  {
    id: "inspect.direction",
    title: "Split into columns or rows",
    keys: ["C"],
    scope: COMPARING,
    run: flipSplit,
  },
  {
    id: "inspect.overlay",
    title: "Overlay A and B",
    keys: ["O"],
    scope: COMPARING,
    run: ({ inspect }) => inspect.setCompare("overlay"),
  },
  {
    id: "inspect.tint",
    title: "Overlay as tint",
    keys: ["T"],
    scope: COMPARING,
    run: overlay("tint"),
  },
  {
    id: "inspect.difference",
    title: "Overlay as difference",
    keys: ["D"],
    scope: COMPARING,
    run: overlay("difference"),
  },
  {
    id: "inspect.solo-a",
    title: "A alone, or the overlay again",
    keys: ["Z"],
    scope: COMPARING,
    enabled: overlaid,
    run: ({ inspect }) => inspect.toggleSolo("a"),
  },
  {
    id: "inspect.solo-b",
    title: "B alone, or the overlay again",
    keys: ["X"],
    scope: COMPARING,
    enabled: overlaid,
    run: ({ inspect }) => inspect.toggleSolo("b"),
  },
  {
    id: "inspect.swap",
    title: "Swap A and B",
    keys: ["Shift+X"],
    scope: COMPARING,
    enabled: ({ inspect }) => inspect.swappable,
    run: ({ inspect }) => inspect.swap(),
  },
  {
    id: "inspect.match",
    title: "Match B's size to A: off, x-height, cap height",
    keys: ["M"],
    scope: COMPARING,
    run: nextMatch,
  },

  // --- Versus --------------------------------------------------------

  {
    id: "inspect.align-natural",
    title: "Align naturally, each on its own",
    keys: ["1"],
    scope: VERSUS,
    run: align("natural"),
  },
  {
    id: "inspect.align-lines",
    title: "Align by lines",
    keys: ["2"],
    scope: VERSUS,
    run: align("lines"),
  },
  {
    id: "inspect.align-words",
    title: "Align by words",
    keys: ["3"],
    scope: VERSUS,
    run: align("words"),
  },
  {
    id: "inspect.align-letters",
    title: "Align by letters",
    keys: ["4"],
    scope: VERSUS,
    run: align("letters"),
  },

  // --- Glyphs --------------------------------------------------------

  {
    id: "inspect.coverage",
    title: "Filter the characters: all, both, only A, only B",
    keys: ["Shift+G"],
    scope: GLYPHS,
    enabled: ({ inspect }) => inspect.filtersCharacters,
    run: ({ inspect }) => inspect.cycleCharacters(),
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
