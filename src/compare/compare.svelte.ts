/**
 * Compare mode state: the two variants under comparison, how they are
 * shown, and the store that mutates and persists them.
 */

import type { Axis } from "../fonts/axes";
import type { FontEntry, FontLibrary } from "../fonts/library";
import { createSaver, loadSaved } from "../persist";
import { DEFAULT_TEXT } from "./samples";

// ---------------------------------------------------------------------
// Model
// ---------------------------------------------------------------------

export type VariantId = "a" | "b";
export const VARIANT_IDS: readonly VariantId[] = ["a", "b"];

export type CompareMode = "off" | "split" | "overlay";
export type SplitDirection = "columns" | "rows";
export type OverlayStyle = "tint" | "difference" | "flip";

/** What the stage lays out: one of the overlay styles, or the mode. */
export type StageView = "off" | "split" | OverlayStyle;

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
export interface CompareState {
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
  /** Panel width in CSS px. */
  panelWidth: number;
  /** Panel section id → whether it is collapsed. Missing: open. */
  collapsed: Record<string, boolean>;
  /** Fonts to fetch again on the next load. */
  fontUrls: string[];
}

const STATE_VERSION = 3;
const STORAGE_KEY = "fontex:compare";

export const SIZE_LIMITS = { min: 6, max: 320 } as const;

export const PANEL_LIMITS = { min: 264, max: 560 } as const;

// Knob keys, as used in `CompareState.links`
export const FONT_KEY = "font";
export const SIZE_KEY = "size";

/** Knob key of a variation axis. */
export function axisKey(tag: string): string {
  return `axis:${tag}`;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function defaultState(): CompareState {
  const variant = (autoOpsz: boolean): Variant => ({
    fontId: "",
    size: 28,
    axes: {},
    autoOpsz,
  });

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

    panelWidth: 304,
    collapsed: {},
    fontUrls: [],
  };
}

/** Read the saved state; `null` when absent or from another version. */
export function loadCompareState(): CompareState | null {
  return loadSaved<CompareState>(STORAGE_KEY, STATE_VERSION);
}

// ---------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------

/**
 * Owns the compare state. Every write goes through a method here;
 * components read `state` and the getters, which are reactive.
 */
export class CompareStore {
  readonly state: CompareState;

  /** Last font-loading message, for the panel's status line. */
  notice = $state("");

  /** Every loaded font, bundled first, then in load order. */
  fonts: FontEntry[] = $state.raw([]);

  private readonly fontsById = $derived(
    new Map(this.fonts.map((font) => [font.id, font])),
  );

  private readonly save = createSaver(STORAGE_KEY, () => this.state);

  constructor(
    private readonly library: FontLibrary,
    saved: CompareState | null,
  ) {
    this.state = $state(saved ?? defaultState());
    this.fonts = library.list();
    this.fit();
  }

  // --- Reads ---------------------------------------------------------

  /** Whether A and B are both on screen. */
  get comparing(): boolean {
    return this.state.compare !== "off";
  }

  get view(): StageView {
    const { compare, overlay } = this.state;

    return compare === "overlay" ? overlay : compare;
  }

  /** The variants on screen. */
  get visible(): readonly VariantId[] {
    return this.comparing ? VARIANT_IDS : VARIANT_IDS.slice(0, 1);
  }

  /** Axis tags of the fonts on screen, in first-seen order. */
  get axisTags(): string[] {
    const tags = this.visible.flatMap((id) =>
      this.font(id).axes.map((axis) => axis.tag),
    );

    return [...new Set(tags)];
  }

  /** A variant's font; an unknown id resolves to the first font. */
  font(id: VariantId): FontEntry {
    const { fontId } = this.state.variants[id];

    return this.fontsById.get(fontId) ?? this.fonts[0];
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
    this.save();
  }

  setCompare(mode: CompareMode): void {
    this.state.compare = mode;
    this.save();
  }

  setSplit(direction: SplitDirection): void {
    this.state.split = direction;
    this.save();
  }

  setOverlay(style: OverlayStyle): void {
    this.state.overlay = style;
    this.save();
  }

  show(id: VariantId): void {
    this.state.shown = id;
    this.save();
  }

  setPanelWidth(width: number): void {
    const { min, max } = PANEL_LIMITS;

    this.state.panelWidth = clamp(Math.round(width), min, max);
    this.save();
  }

  setCollapsed(section: string, collapsed: boolean): void {
    this.state.collapsed[section] = collapsed;
    this.save();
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

      this.fit();
    }

    this.save();
  }

  setFont(id: VariantId, fontId: string): void {
    for (const target of this.targets(FONT_KEY, id)) {
      this.state.variants[target].fontId = fontId;
    }

    this.fit();
    this.save();
  }

  setSize(id: VariantId, size: number): void {
    const { min, max } = SIZE_LIMITS;

    for (const target of this.targets(SIZE_KEY, id)) {
      this.state.variants[target].size = clamp(size, min, max);
    }

    this.save();
  }

  /** Set an axis on every target whose font has it, within its range. */
  setAxis(id: VariantId, tag: string, value: number): void {
    for (const target of this.targets(axisKey(tag), id)) {
      const axis = this.axis(target, tag);
      if (!axis) continue;

      this.state.variants[target].axes[tag] = clamp(value, axis.min, axis.max);
    }

    this.save();
  }

  setAutoOpsz(id: VariantId, auto: boolean): void {
    for (const target of this.targets(axisKey("opsz"), id)) {
      this.state.variants[target].autoOpsz = auto;
    }

    this.save();
  }

  // --- Fonts ---------------------------------------------------------

  async addFontFile(file: File): Promise<void> {
    await this.adopt(file.name, () => this.library.addFile(file));
  }

  async addFontUrl(url: string): Promise<void> {
    const font = await this.adopt(url, () => this.library.addUrl(url));

    if (font && !this.state.fontUrls.includes(url)) {
      this.state.fontUrls.push(url);
      this.save();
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
    try {
      const font = await load();
      const known = this.fontsById.has(font.id);

      this.fonts = this.library.list();

      if (!known) {
        for (const target of this.targets(FONT_KEY, "a")) {
          this.state.variants[target].fontId = font.id;
        }
      }

      this.fit();
      this.notice = `${font.label}: ${describeAxes(font)}`;
      this.save();

      return font;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);

      this.notice = `${source}: ${reason}`;

      return null;
    }
  }

  // --- Internals -----------------------------------------------------

  /** The variants a write to `key` on `id` lands on. */
  private targets(key: string, id: VariantId): readonly VariantId[] {
    return this.isLinked(key) ? VARIANT_IDS : [id];
  }

  /**
   * Pull every variant back inside what its font allows. For changes
   * of font or links only: a knob drag clamps its own value.
   */
  private fit(): void {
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
}

/** Short axis summary, e.g. `wght 100–900, opsz 14–32`. */
function describeAxes(font: FontEntry): string {
  if (font.axes.length === 0) return "static font, no axes";

  return font.axes
    .map((axis) => `${axis.tag} ${axis.min}–${axis.max}`)
    .join(", ");
}
