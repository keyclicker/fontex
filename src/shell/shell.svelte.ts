/**
 * The app shell's own state: which mode is open, the theme and
 * whether the inspector shows. The mode is also the route,
 * `#/<mode>`.
 */

import type { InspectMode } from "../inspect/inspect.svelte";
import { createSaver, loadSaved } from "../persist";
import {
  type IconComponent,
  IconCharacters,
  IconCompare,
  IconFont,
  IconLibrary,
} from "../ui/icons";

// ---------------------------------------------------------------------
// Model
// ---------------------------------------------------------------------

/** The Library, or one of the three views of the layers. */
export type ModeId = "library" | InspectMode;
export type Theme = "light" | "dark";

/** The app's dialogs: the shortcut cheat sheet, the command palette. */
export type DialogId = "shortcuts" | "palette";

/** One of the app's top-level modes. */
export interface Mode {
  id: ModeId;
  label: string;
  icon: IconComponent;
}

/** Every mode, in tab order. */
export const MODES: readonly Mode[] = [
  { id: "library", label: "Library", icon: IconLibrary },
  { id: "font", label: "Font", icon: IconFont },
  { id: "compare", label: "Compare", icon: IconCompare },
  { id: "characters", label: "Characters", icon: IconCharacters },
];

/** Shell state that survives a reload. */
export interface ShellState {
  version: typeof STATE_VERSION;
  mode: ModeId;
  theme: Theme;
  /**
   * Whether the inspector shows: the pane on the right of every mode,
   * which holds the settings of what the mode has open.
   */
  inspector: boolean;
}

const STATE_VERSION = 5;
const STORAGE_KEY = "fontex:shell";

const DEFAULT_MODE: ModeId = "font";

function defaultState(): ShellState {
  const dark = matchMedia("(prefers-color-scheme: dark)").matches;

  return {
    version: STATE_VERSION,
    mode: DEFAULT_MODE,
    theme: dark ? "dark" : "light",
    inspector: true,
  };
}

// ---------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------

/** Owns the shell state. Every write goes through a method here. */
export class Shell {
  readonly state: ShellState = $state(
    loadSaved<ShellState>(STORAGE_KEY, STATE_VERSION) ?? defaultState(),
  );

  /** The dialog on screen. Closed on every load. */
  dialog: DialogId | null = $state(null);

  private readonly save = createSaver(STORAGE_KEY, () => this.state);

  constructor() {
    // An address that names a mode wins over the saved one
    this.state.mode = modeAt(location.hash) ?? this.state.mode;
    this.follow();

    window.addEventListener("hashchange", () => this.follow());

    this.paint();
  }

  /** The mode showing the layers, if one is. */
  get inspectMode(): InspectMode | null {
    const { mode } = this.state;

    return mode === "library" ? null : mode;
  }

  /** Open a mode, and put it in the address. */
  setMode(mode: ModeId): void {
    location.hash = routeOf(mode);
    this.follow();
  }

  setTheme(theme: Theme): void {
    this.state.theme = theme;

    this.paint();
    this.save();
  }

  toggleTheme(): void {
    this.setTheme(this.state.theme === "dark" ? "light" : "dark");
  }

  setInspector(shown: boolean): void {
    this.state.inspector = shown;
    this.save();
  }

  toggleInspector(): void {
    this.setInspector(!this.state.inspector);
  }

  /** Open a dialog in place of any other; close it if it is open. */
  toggleDialog(dialog: DialogId): void {
    this.dialog = this.dialog === dialog ? null : dialog;
  }

  closeDialog(): void {
    this.dialog = null;
  }

  /** Take the mode from the address; an unknown one is put back. */
  private follow(): void {
    const mode = modeAt(location.hash);

    if (!mode) {
      history.replaceState(null, "", routeOf(this.state.mode));
      return;
    }

    if (mode === this.state.mode) return;

    this.state.mode = mode;
    this.save();
  }

  /**
   * Put the theme on the root, for the tokens to pick up, and tell the
   * window around the page its colour.
   */
  private paint(): void {
    const root = document.documentElement;
    root.dataset.theme = this.state.theme;

    const colour = getComputedStyle(root).getPropertyValue("--bar");

    document
      .querySelector('meta[name="theme-color"]')!
      .setAttribute("content", colour);
  }
}

// ---------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------

function routeOf(mode: ModeId): string {
  return `#/${mode}`;
}

/** The mode a location hash names, if any. */
function modeAt(hash: string): ModeId | undefined {
  return MODES.find((mode) => routeOf(mode.id) === hash)?.id;
}
