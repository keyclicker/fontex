/**
 * App state: the two variants under comparison, how they are shown,
 * and the store that mutates, broadcasts and persists them.
 */

import type { Axis } from "./fonts/axes";
import type { FontEntry, FontLibrary } from "./fonts/library";
import { DEFAULT_TEXT } from "./samples";

// ---------------------------------------------------------------------
// Model
// ---------------------------------------------------------------------

export type VariantId = "a" | "b";
export const VARIANT_IDS: readonly VariantId[] = ["a", "b"];

export type CompareMode = "off" | "split" | "overlay";
export type SplitDirection = "columns" | "rows";
export type OverlayStyle = "tint" | "difference" | "flip";
export type Theme = "light" | "dark";
export type PanelSide = "left" | "right";

/** One side of the comparison. */
export interface Variant {
  fontId: string;
  /** Font size in CSS px. */
  size: number;
  /** Axis tag → value, for every axis of the variant's font. */
  axes: Record<string, number>;
  /** Let the browser derive `opsz` from the font size. */
  autoOpsz: boolean;
}

/** Everything that survives a reload. */
export interface State {
  version: typeof STATE_VERSION;
  text: string;
  compare: CompareMode;
  /** How the split lays A and B out. */
  split: SplitDirection;
  overlay: OverlayStyle;
  /** The variant the Flip overlay currently shows. */
  shown: VariantId;
  /** Knob key → whether A and B share its value. Missing: linked. */
  links: Record<string, boolean>;
  variants: Record<VariantId, Variant>;
  theme: Theme;
  panelSide: PanelSide;
  /** Panel width in CSS px. */
  panelWidth: number;
  /** Fonts to fetch again on the next load. */
  fontUrls: string[];
}

/** `values`: numbers or text moved. `structure`: knobs must rebuild. */
export type Change = "values" | "structure";

const STATE_VERSION = 2;
const STORAGE_KEY = "fontex:state";
const SAVE_DELAY_MS = 300;

export const SIZE_LIMITS = { min: 6, max: 320 } as const;

export const PANEL_LIMITS = { min: 300, max: 640 } as const;

// Knob keys, as used in `State.links`
export const FONT_KEY = "font";
export const SIZE_KEY = "size";

/** Knob key of a variation axis. */
export function axisKey(tag: string): string {
  return `axis:${tag}`;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function defaultState(): State {
  const variant = (autoOpsz: boolean): Variant => ({
    fontId: "",
    size: 28,
    axes: {},
    autoOpsz,
  });

  const dark = matchMedia("(prefers-color-scheme: dark)").matches;

  return {
    version: STATE_VERSION,
    text: DEFAULT_TEXT,
    compare: "off",
    split: "columns",
    overlay: "tint",
    shown: "a",

    // Start with something to compare: auto against the axis default
    links: { [axisKey("opsz")]: false },
    variants: { a: variant(true), b: variant(false) },

    theme: dark ? "dark" : "light",
    panelSide: "left",
    panelWidth: 336,
    fontUrls: [],
  };
}

/** Read the saved state; `null` when absent or from another version. */
export function loadState(): State | null {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");

    return saved?.version === STATE_VERSION ? (saved as State) : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------

/** Owns the state. Every write goes through a method here. */
export class Store {
  readonly state: State;

  /** Last font-loading message, for the panel's status line. */
  notice = "";

  private readonly listeners = new Set<(change: Change) => void>();
  private saveTimer = 0;

  constructor(
    private readonly library: FontLibrary,
    saved: State | null,
  ) {
    this.state = saved ?? defaultState();
    this.fitAll();
  }

  subscribe(listener: (change: Change) => void): void {
    this.listeners.add(listener);
  }

  // --- Reads ---------------------------------------------------------

  fonts(): FontEntry[] {
    return this.library.list();
  }

  font(id: VariantId): FontEntry {
    return this.library.get(this.state.variants[id].fontId);
  }

  axis(id: VariantId, tag: string): Axis | undefined {
    return this.font(id).axes.find((axis) => axis.tag === tag);
  }

  /** Whether `id` leaves `opsz` to the browser. */
  usesAutoOpsz(id: VariantId): boolean {
    return this.state.variants[id].autoOpsz && !!this.axis(id, "opsz");
  }

  /** The value the browser renders with, auto `opsz` included. */
  axisValue(id: VariantId, tag: string): number {
    const variant = this.state.variants[id];
    const axis = this.axis(id, tag);

    if (axis && tag === "opsz" && variant.autoOpsz) {
      return clamp(variant.size, axis.min, axis.max);
    }

    return variant.axes[tag] ?? 0;
  }

  isLinked(key: string): boolean {
    return this.state.links[key] ?? true;
  }

  // --- View ----------------------------------------------------------

  setText(text: string): void {
    this.state.text = text;
    this.emit("values");
  }

  setCompare(mode: CompareMode): void {
    this.state.compare = mode;
    this.emit("structure");
  }

  setSplit(direction: SplitDirection): void {
    this.state.split = direction;
    this.emit("values");
  }

  setOverlay(style: OverlayStyle): void {
    this.state.overlay = style;
    this.emit("values");
  }

  show(id: VariantId): void {
    this.state.shown = id;
    this.emit("values");
  }

  setTheme(theme: Theme): void {
    this.state.theme = theme;
    this.emit("values");
  }

  setPanelSide(side: PanelSide): void {
    this.state.panelSide = side;
    this.emit("values");
  }

  /** Resize the panel. `values` only: a rebuild would drop the drag. */
  setPanelWidth(width: number): void {
    const { min, max } = PANEL_LIMITS;

    this.state.panelWidth = clamp(Math.round(width), min, max);
    this.emit("values");
  }

  // --- Knobs ---------------------------------------------------------

  /** Link or unlink a knob. Linking copies A's value onto B. */
  setLinked(key: string, linked: boolean): void {
    this.state.links[key] = linked;

    if (linked) {
      const { a, b } = this.state.variants;

      if (key === FONT_KEY) b.fontId = a.fontId;
      if (key === SIZE_KEY) b.size = a.size;

      for (const tag of Object.keys(a.axes)) {
        if (key !== axisKey(tag)) continue;

        b.axes[tag] = a.axes[tag];
        if (tag === "opsz") b.autoOpsz = a.autoOpsz;
      }

      this.fitAll();
    }

    this.emit("structure");
  }

  setFont(id: VariantId, fontId: string): void {
    for (const target of this.targets(FONT_KEY, id)) {
      this.state.variants[target].fontId = fontId;
    }

    this.fitAll();
    this.emit("structure");
  }

  setSize(id: VariantId, size: number): void {
    for (const target of this.targets(SIZE_KEY, id)) {
      this.state.variants[target].size = size;
    }

    this.fitAll();
    this.emit("values");
  }

  setAxis(id: VariantId, tag: string, value: number): void {
    for (const target of this.targets(axisKey(tag), id)) {
      this.state.variants[target].axes[tag] = value;
    }

    this.fitAll();
    this.emit("values");
  }

  setAutoOpsz(id: VariantId, auto: boolean): void {
    for (const target of this.targets(axisKey("opsz"), id)) {
      this.state.variants[target].autoOpsz = auto;
    }

    this.emit("values");
  }

  // --- Fonts ---------------------------------------------------------

  async addFontFile(file: File): Promise<void> {
    await this.adopt(file.name, () => this.library.addFile(file));
  }

  async addFontUrl(url: string): Promise<void> {
    const font = await this.adopt(url, () => this.library.addUrl(url));

    if (font && !this.state.fontUrls.includes(url)) {
      this.state.fontUrls.push(url);
      this.emit("values");
    }
  }

  /**
   * Run a font load and report it in `notice`. A new font goes onto
   * A; a reloaded one keeps whichever variants already use it.
   */
  private async adopt(
    source: string,
    load: () => Promise<FontEntry>,
  ): Promise<FontEntry | null> {
    const known = new Set(this.fonts().map((font) => font.id));

    try {
      const font = await load();

      if (!known.has(font.id)) {
        for (const target of this.targets(FONT_KEY, "a")) {
          this.state.variants[target].fontId = font.id;
        }
      }

      this.fitAll();
      this.notice = `${font.label}: ${describeAxes(font)}`;
      this.emit("structure");

      return font;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);

      this.notice = `${source}: ${reason}`;
      this.emit("values");

      return null;
    }
  }

  // --- Internals -----------------------------------------------------

  /** The variants a write to `key` on `id` lands on. */
  private targets(key: string, id: VariantId): readonly VariantId[] {
    return this.isLinked(key) ? VARIANT_IDS : [id];
  }

  /** Pull every variant back inside what its font allows. */
  private fitAll(): void {
    for (const id of VARIANT_IDS) {
      const variant = this.state.variants[id];
      const font = this.font(id);

      const axes: Record<string, number> = {};
      for (const axis of font.axes) {
        const value = variant.axes[axis.tag] ?? axis.default;
        axes[axis.tag] = clamp(value, axis.min, axis.max);
      }

      variant.fontId = font.id;
      variant.axes = axes;
      variant.size = clamp(variant.size, SIZE_LIMITS.min, SIZE_LIMITS.max);
    }
  }

  private emit(change: Change): void {
    for (const listener of this.listeners) listener(change);

    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => this.save(), SAVE_DELAY_MS);
  }

  private save(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // Storage is full or blocked: the session still works
    }
  }
}

/** Short axis summary, e.g. `wght 100–900, opsz 14–32`. */
function describeAxes(font: FontEntry): string {
  if (font.axes.length === 0) return "static font, no axes";

  return font.axes
    .map((axis) => `${axis.tag} ${axis.min}–${axis.max}`)
    .join(", ");
}
