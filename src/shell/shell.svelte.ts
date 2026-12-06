/**
 * The app shell's own state: which mode is open, the theme and the
 * side panels dock on. The mode is also the route, `#/<mode>`.
 */

import { createSaver, loadSaved } from "../persist";
import {
  IconCompare,
  type IconComponent,
  IconGlyphs,
  IconLibrary,
} from "../ui/icons";

// ---------------------------------------------------------------------
// Model
// ---------------------------------------------------------------------

export type ModeId = "library" | "compare" | "glyphs";
export type Theme = "light" | "dark";
export type PanelSide = "left" | "right";

/** The app's dialogs: the shortcut cheat sheet, the command palette. */
export type DialogId = "shortcuts" | "palette";

/** One of the app's top-level modes. */
export interface Mode {
  id: ModeId;
  label: string;
  icon: IconComponent;
  /** Whether the mode has a view yet. */
  ready: boolean;
}

/** Every mode, in tab order. */
export const MODES: readonly Mode[] = [
  { id: "library", label: "Library", icon: IconLibrary, ready: true },
  { id: "compare", label: "Compare", icon: IconCompare, ready: true },
  { id: "glyphs", label: "Glyphs", icon: IconGlyphs, ready: false },
];

/** Shell state that survives a reload. */
export interface ShellState {
  version: typeof STATE_VERSION;
  mode: ModeId;
  theme: Theme;
  /** Where side panels dock, in every mode. */
  panelSide: PanelSide;
}

const STATE_VERSION = 1;
const STORAGE_KEY = "fontex:shell";

const DEFAULT_MODE: ModeId = "compare";

function defaultState(): ShellState {
  const dark = matchMedia("(prefers-color-scheme: dark)").matches;

  return {
    version: STATE_VERSION,
    mode: DEFAULT_MODE,
    theme: dark ? "dark" : "light",
    panelSide: "left",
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

  setPanelSide(side: PanelSide): void {
    this.state.panelSide = side;
    this.save();
  }

  /** Dock the panels on the other side. */
  flipPanelSide(): void {
    this.setPanelSide(this.state.panelSide === "left" ? "right" : "left");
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

  /** Put the theme on the root, for the tokens to pick up. */
  private paint(): void {
    document.documentElement.dataset.theme = this.state.theme;
  }
}

// ---------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------

function routeOf(mode: ModeId): string {
  return `#/${mode}`;
}

/** The ready mode a location hash names, if any. */
function modeAt(hash: string): ModeId | undefined {
  return MODES.find((mode) => mode.ready && routeOf(mode.id) === hash)?.id;
}
