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

import type { Rating } from "../catalog";
import type { AlignMode, SizeMatch } from "../inspect/align";
import {
  ABOUT_SECTION,
  type LayerId,
  type LayerLetter,
  type OverlayStyle,
} from "../inspect/inspect.svelte";
import { type App, openFont } from "../shell/app";
import { focusAnchor, pressAnchor } from "../ui/anchors";
import { type Command, Keymap, type Scope } from "./keymap";

// ---------------------------------------------------------------------
// Scopes
// ---------------------------------------------------------------------

const LIBRARY: Scope = ["library"];
const COMPARE: Scope = ["compare"];
const CHARACTERS: Scope = ["characters"];

// The modes that show the layers
const INSPECTING: Scope = ["font", "compare", "characters"];

// The modes that show the sample text
const TEXT: Scope = ["font", "compare"];

// The modes that show every visible layer together
const COMPARING: Scope = ["compare", "characters"];

// ---------------------------------------------------------------------
// Anchors
// ---------------------------------------------------------------------

/** The controls commands reach for; each carries its name here. */
export const ANCHOR = {
  sampleText: "inspect.text",
  addLayer: "inspect.add",
  /** A layer's font picker, in its row of the list. */
  layerFont: (id: LayerId) => `inspect.font.${id}`,
  features: "inspect.features",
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

/** Split the layers, the other way round when they are split already. */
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

// The order the size matching key steps through
const MATCHES: readonly SizeMatch[] = ["off", "x-height", "cap-height"];

/** Match the size by the next height, or by none after the last. */
const nextMatch: Run = ({ inspect }) => {
  const at = MATCHES.indexOf(inspect.state.match);

  inspect.setMatch(MATCHES[(at + 1) % MATCHES.length]);
};

/** Open the selected layer's font picker. */
const pickFont: Run = ({ inspect }) =>
  void pressAnchor(ANCHOR.layerFont(inspect.selected!));

/** Open the font picker that adds a layer. */
const addLayer: Run = () => void pressAnchor(ANCHOR.addLayer);

const hasSelectedLayer: Check = ({ inspect }) => inspect.selected !== null;

const selectLayer =
  (index: number): Run =>
  ({ inspect }) =>
    inspect.selectAt(index);

// A layer's key does nothing while there is no layer at its place
const hasLayer =
  (index: number): Check =>
  ({ inspect }) =>
    index < inspect.layers.length;

const moveLayer =
  (step: number): Run =>
  ({ inspect }) =>
    inspect.moveSelected(step);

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

const hasSelectedFont: Check = ({ library }) => !!library.selected;

const rate =
  (rating: Rating): Run =>
  ({ library }) =>
    library.rate(library.state.selected, rating);

// A slot's key does nothing past the next free letter
const hasSlot =
  (index: number): Check =>
  ({ library }) =>
    !!library.selected &&
    index < library.layers.slots(library.state.selected).length;

const pressSlot =
  (index: number): Run =>
  ({ library }) =>
    library.layers.pressSlot(index, library.state.selected);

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
    id: "app.font",
    title: "Open Font",
    keys: ["W"],
    scope: "app",
    run: ({ shell }) => shell.setMode("font"),
  },
  {
    id: "app.compare",
    title: "Open Compare",
    keys: ["E"],
    scope: "app",
    run: ({ shell }) => shell.setMode("compare"),
  },
  {
    id: "app.characters",
    title: "Open Characters",
    keys: ["R"],
    scope: "app",
    run: ({ shell }) => shell.setMode("characters"),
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
    enabled: hasSelectedFont,
    run: rate(1),
  },
  {
    id: "library.rate-2",
    title: "Give the font 2 stars",
    keys: ["2"],
    scope: LIBRARY,
    enabled: hasSelectedFont,
    run: rate(2),
  },
  {
    id: "library.rate-3",
    title: "Give the font 3 stars",
    keys: ["3"],
    scope: LIBRARY,
    enabled: hasSelectedFont,
    run: rate(3),
  },
  {
    id: "library.rate-4",
    title: "Give the font 4 stars",
    keys: ["4"],
    scope: LIBRARY,
    enabled: hasSelectedFont,
    run: rate(4),
  },
  {
    id: "library.rate-5",
    title: "Give the font 5 stars",
    keys: ["5"],
    scope: LIBRARY,
    enabled: hasSelectedFont,
    run: rate(5),
  },
  {
    id: "library.rate-0",
    title: "Clear the font's rating",
    keys: ["0"],
    scope: LIBRARY,
    enabled: hasSelectedFont,
    run: rate(0),
  },
  {
    id: "library.note",
    title: "Edit the note",
    keys: ["N"],
    scope: LIBRARY,
    enabled: hasSelectedFont,
    run: () => void focusAnchor(ANCHOR.note),
  },
  {
    id: "library.lists",
    title: "Add the font to a list",
    keys: ["L"],
    scope: LIBRARY,
    enabled: hasSelectedFont,
    run: () => void focusAnchor(ANCHOR.lists),
  },
  {
    id: "library.open",
    title: "Open the font in Font, on the selected layer",
    keys: ["Enter"],
    scope: LIBRARY,
    enabled: hasSelectedFont,
    run: (app) => openFont(app, app.library.state.selected),
  },
  {
    id: "library.slot-z",
    title: "Put the font on layer Z, or take it off",
    keys: ["Z"],
    scope: LIBRARY,
    enabled: hasSlot(0),
    run: pressSlot(0),
  },
  {
    id: "library.slot-x",
    title: "Put the font on layer X, or take it off",
    keys: ["X"],
    scope: LIBRARY,
    enabled: hasSlot(1),
    run: pressSlot(1),
  },
  {
    id: "library.slot-c",
    title: "Put the font on layer C, or take it off",
    keys: ["C"],
    scope: LIBRARY,
    enabled: hasSlot(2),
    run: pressSlot(2),
  },
  {
    id: "library.slot-v",
    title: "Put the font on layer V, or take it off",
    keys: ["V"],
    scope: LIBRARY,
    enabled: hasSlot(3),
    run: pressSlot(3),
  },
  {
    id: "library.variable",
    title: "Variable fonts only, on or off",
    keys: ["Shift+V"],
    scope: LIBRARY,
    run: ({ library }) =>
      library.setFilter(
        "variable",
        library.state.filters.variable ? undefined : true,
      ),
  },
  {
    id: "library.clear-layers",
    title: "Take every font off the layers",
    keys: ["Shift+Delete"],
    scope: LIBRARY,
    enabled: ({ library }) => library.layers.layers.length > 0,
    run: ({ library }) => library.layers.clearLayers(),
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

  // --- Font, Compare and Characters ---------------------------------

  {
    id: "inspect.layer-z",
    title: "Select layer Z",
    keys: ["Z"],
    scope: INSPECTING,
    enabled: hasLayer(0),
    run: selectLayer(0),
  },
  {
    id: "inspect.layer-x",
    title: "Select layer X",
    keys: ["X"],
    scope: INSPECTING,
    enabled: hasLayer(1),
    run: selectLayer(1),
  },
  {
    id: "inspect.layer-c",
    title: "Select layer C",
    keys: ["C"],
    scope: INSPECTING,
    enabled: hasLayer(2),
    run: selectLayer(2),
  },
  {
    id: "inspect.layer-v",
    title: "Select layer V",
    keys: ["V"],
    scope: INSPECTING,
    enabled: hasLayer(3),
    run: selectLayer(3),
  },
  {
    id: "inspect.move-up",
    title: "Move the layer up",
    keys: [","],
    scope: INSPECTING,
    repeat: true,
    enabled: hasSelectedLayer,
    run: moveLayer(-1),
  },
  {
    id: "inspect.move-down",
    title: "Move the layer down",
    keys: ["."],
    scope: INSPECTING,
    repeat: true,
    enabled: hasSelectedLayer,
    run: moveLayer(1),
  },
  {
    id: "inspect.visible",
    title: "Show or hide the layer in Compare and Characters",
    keys: ["H"],
    scope: INSPECTING,
    enabled: hasSelectedLayer,
    run: ({ inspect }) => inspect.toggleVisible(inspect.selected!),
  },
  {
    id: "inspect.add",
    title: "Add a layer",
    keys: ["A"],
    scope: INSPECTING,
    enabled: ({ inspect }) => !inspect.full,
    run: addLayer,
  },
  {
    id: "inspect.remove",
    title: "Remove the layer",
    keys: ["Delete", "Backspace"],
    scope: INSPECTING,
    enabled: hasSelectedLayer,
    run: ({ inspect }) => inspect.removeLayer(inspect.selected!),
  },
  {
    id: "inspect.font",
    title: "Pick the layer's font",
    keys: ["F"],
    scope: INSPECTING,
    enabled: hasSelectedLayer,
    run: pickFont,
  },
  {
    id: "inspect.features",
    title: "Find a feature",
    keys: ["Shift+F"],
    scope: INSPECTING,
    enabled: hasSelectedLayer,
    run: () => void focusAnchor(ANCHOR.features, "start"),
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

  // --- Font and Compare ----------------------------------------------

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

  // --- Compare and Characters ----------------------------------------

  {
    id: "inspect.split",
    title: "Split the layers",
    keys: ["S"],
    scope: COMPARING,
    run: ({ inspect }) => inspect.setCompare("split"),
  },
  {
    id: "inspect.direction",
    title: "Split into columns or rows",
    keys: ["Shift+S"],
    scope: COMPARING,
    run: flipSplit,
  },
  {
    id: "inspect.overlay",
    title: "Overlay the layers",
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
    id: "inspect.match",
    title: "Match sizes to the first layer: off, x-height, cap height",
    keys: ["M"],
    scope: COMPARING,
    run: nextMatch,
  },

  // --- Compare -------------------------------------------------------

  {
    id: "inspect.align-natural",
    title: "Align naturally, each on its own",
    keys: ["1"],
    scope: COMPARE,
    run: align("natural"),
  },
  {
    id: "inspect.align-lines",
    title: "Align by lines",
    keys: ["2"],
    scope: COMPARE,
    run: align("lines"),
  },
  {
    id: "inspect.align-words",
    title: "Align by words",
    keys: ["3"],
    scope: COMPARE,
    run: align("words"),
  },
  {
    id: "inspect.align-letters",
    title: "Align by letters",
    keys: ["4"],
    scope: COMPARE,
    run: align("letters"),
  },

  // --- Characters ----------------------------------------------------

  {
    id: "inspect.coverage",
    title: "Filter the characters: all, in every layer, not in every layer",
    keys: ["Shift+G"],
    scope: CHARACTERS,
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

/** The shortcut that puts the selected font on a layer's slot. */
export function slotShortcut(letter: LayerLetter): string | undefined {
  const key = letter.toLowerCase() as Lowercase<LayerLetter>;

  return shortcut(`library.slot-${key}`);
}
