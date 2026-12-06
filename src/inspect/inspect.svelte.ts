/**
 * The state of fonts A and B, which Specimen, Versus and Glyphs show
 * three ways, and the store that mutates and persists it.
 */

import { SvelteMap, SvelteSet } from "svelte/reactivity";

import {
  type FaceInfo,
  faceKey,
  type FaceStyle,
  faceStyle,
  type FontAxis,
  fontCss,
  type FontState,
  type LoadedFont,
  snapToAxis,
} from "../catalog";
import type { Fonts } from "../fonts/fonts.svelte";
import { createSaver, loadSaved } from "../persist";
import { type AlignMode, matchedSize, type SizeMatch } from "./align";
import { DEFAULT_TEXT } from "./samples";

// ---------------------------------------------------------------------
// Model
// ---------------------------------------------------------------------

export type VariantId = "a" | "b";
export const VARIANT_IDS: readonly VariantId[] = ["a", "b"];

/**
 * The modes that show the store, each a view of the same A and B:
 * one font's text, A against B in text, A against B by character.
 */
export type InspectMode = "specimen" | "versus" | "glyphs";

/** How Versus and Glyphs lay A and B out: side by side, or overlaid. */
export type CompareMode = "split" | "overlay";
export type SplitDirection = "columns" | "rows";
export type OverlayStyle = "tint" | "difference";

/**
 * How the stage lays the variants out: one alone, as Specimen shows
 * it; split; one of the overlay styles; or one variant alone in the
 * overlay's place, natively drawn.
 */
export type StageLayout = "single" | "split" | OverlayStyle | "solo";

/**
 * Which characters the character view lists while A and B draw with
 * different fonts: every one, those both fonts have, or those only one
 * of them has.
 */
export type CharacterFilter = "all" | "both" | "only-a" | "only-b";

/** Every {@link CharacterFilter}, in the order a cycle goes through. */
export const CHARACTER_FILTERS: readonly CharacterFilter[] = [
  "all",
  "both",
  "only-a",
  "only-b",
];

/** One side of the comparison. */
export interface Variant {
  /** Catalog id of its family, e.g. `google:roboto-flex`. */
  fontId: string;
  /** Font size in CSS px. */
  size: number;
  /** Axis tag → value, for every knob axis of the variant's font. */
  axes: Record<string, number>;
  /** Let the browser derive `opsz` from the font size. */
  autoOpsz: boolean;
  /**
   * OpenType feature tag → forced on or off. A feature left at its
   * default has no entry.
   */
  features: Record<string, boolean>;
}

/** Everything that survives a reload. */
export interface InspectState {
  version: typeof STATE_VERSION;
  text: string;
  /** What the character view lists. */
  characters: CharacterFilter;
  compare: CompareMode;
  /** How the split lays A and B out. */
  split: SplitDirection;
  overlay: OverlayStyle;
  /** How A's text is laid against B's while both show. */
  align: AlignMode;
  /** The height B is scaled to share with A while both show. */
  match: SizeMatch;
  /** Knob key → whether A and B share its value. Missing: linked. */
  links: Record<string, boolean>;
  variants: Record<VariantId, Variant>;
  /** Panel width in CSS px. */
  panelWidth: number;
  /** Panel section id → whether it is collapsed. Missing: open. */
  collapsed: Record<string, boolean>;
}

/**
 * What a variant's font files say, as far as it is known.
 *
 * - `undefined`: not read yet; it is on its way.
 * - `null`: the files couldn't be had or read.
 */
export type KnownInfo = FaceInfo | null | undefined;

/** A line about the last font load, for the panel. */
export interface Notice {
  text: string;
  /** The load failed. */
  failed: boolean;
}

const STATE_VERSION = 8;
const STORAGE_KEY = "fontex:inspect";

/**
 * The family a fresh store shows, and where a variant goes whose
 * saved family can't be had: the curated Inter. It comes over the
 * network once, then from the font cache.
 */
export const DEFAULT_FONT_ID = "registry:inter";

// Why a saved font isn't in the catalog: a file dropped in another
// session, or a family its source no longer lists
const GONE = new Error("It is no longer in the catalog.");

export const SIZE_LIMITS = { min: 6, max: 320 } as const;

export const PANEL_LIMITS = { min: 264, max: 560 } as const;

// Knob keys, as used in `InspectState.links`
export const FONT_KEY = "font";
export const SIZE_KEY = "size";

// Panel section ids, as used in `InspectState.collapsed`
export const ALIGN_SECTION = "align";
export const ABOUT_SECTION = "about";

/** Section id of a variant's feature list. */
export function featuresSection(id: VariantId): string {
  return `features:${id}`;
}

/** Section id of a group of a variant's feature list. */
export function featureGroupSection(id: VariantId, group: string): string {
  return `${featuresSection(id)}:${group}`;
}

/** Knob key of a variation axis. */
export function axisKey(tag: string): string {
  return `axis:${tag}`;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function defaultState(): InspectState {
  const variant = (autoOpsz: boolean): Variant => ({
    fontId: DEFAULT_FONT_ID,
    size: 28,
    axes: {},
    autoOpsz,
    features: {},
  });

  return {
    version: STATE_VERSION,
    text: DEFAULT_TEXT,
    characters: "all",
    compare: "split",
    split: "columns",
    overlay: "tint",
    align: "natural",
    match: "off",

    // Start with something to compare: auto against the axis default.
    // Families are apart from the start: two fonts are the usual case
    links: { [FONT_KEY]: false, [axisKey("opsz")]: false },
    variants: { a: variant(true), b: variant(false) },

    panelWidth: 304,

    // Reference material starts closed: the knobs come first
    collapsed: {
      ...Object.fromEntries(
        VARIANT_IDS.flatMap((id) => [
          [featuresSection(id), true],
          [featureGroupSection(id, "other"), true],
        ]),
      ),
      [ABOUT_SECTION]: true,
    },
  };
}

/** Read the saved state; `null` when absent or from another version. */
export function loadInspectState(): InspectState | null {
  return loadSaved<InspectState>(STORAGE_KEY, STATE_VERSION);
}

// ---------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------

/**
 * Owns the state of A and B. Every write goes through a method here;
 * components read `state` and the getters, which are reactive. What
 * the getters say about the screen follows the mode showing the store.
 *
 * A variant names its family by catalog id. Loading one takes a
 * moment: until it is here the variant keeps showing what it had, and
 * `loading` says what is coming. After a reload it has nothing to show
 * until its font is in: see {@link InspectStore.font}.
 */
export class InspectStore {
  readonly state: InspectState;

  /** About the last font load; `null` before any. */
  notice: Notice | null = $state(null);

  /**
   * The variant shown alone in the overlay's place, if one is. For a
   * quick look, so it isn't saved.
   */
  solo: VariantId | null = $state(null);

  /** The variant Specimen shows. Not saved: Specimen opens on A. */
  specimen: VariantId = $state("a");

  /** Variant → id of the family on its way to it. */
  readonly loading: Partial<Record<VariantId, string>> = $state({});

  /** Settles once the saved fonts are back, or have failed. */
  readonly restored: Promise<void>;

  /** Family id → the loaded font, for the families in use. */
  private readonly loaded = new SvelteMap<string, LoadedFont>();

  /** Face → what its files say, for the faces of the fonts in use. */
  private readonly infos = new SvelteMap<string, FaceInfo>();

  /** The reads of font information that failed, by {@link readKey}. */
  private readonly unreadable = new SvelteSet<string>();

  /** Every read asked for, by {@link readKey}: none is asked twice. */
  private readonly asked = new Set<string>();

  private readonly save = createSaver(STORAGE_KEY, () => this.state);

  /**
   * Starts loading the fonts `saved` names, or the default font.
   *
   * @param shown - The mode showing the store; `null` while another
   *   mode is on screen.
   */
  constructor(
    private readonly fonts: Fonts,
    saved: InspectState | null,
    private readonly shown: () => InspectMode | null,
  ) {
    this.state = $state(saved ?? defaultState());

    this.restored = this.restore();
  }

  // --- Reads ---------------------------------------------------------

  /** The mode showing the store, if one is. */
  get mode(): InspectMode | null {
    return this.shown();
  }

  /** Whether A and B are both on screen: in Versus and in Glyphs. */
  get comparing(): boolean {
    return this.mode === "versus" || this.mode === "glyphs";
  }

  /** Whether A and B are on screen on top of each other. */
  get overlaid(): boolean {
    return this.comparing && this.state.compare === "overlay";
  }

  get layout(): StageLayout {
    const { compare, overlay } = this.state;

    if (!this.comparing) return "single";
    if (compare === "split") return "split";

    return this.solo ? "solo" : overlay;
  }

  /** The variant on screen by itself: Specimen's, or one solo. */
  get alone(): VariantId | null {
    return this.comparing ? this.solo : this.specimen;
  }

  /** How the sample is aligned: each variant on its own but in Versus. */
  get alignment(): AlignMode {
    return this.mode === "versus" ? this.state.align : "natural";
  }

  /**
   * The size that size matching sets B in, so that it stands as tall
   * as A. `undefined` while matching is off, B is not on screen, or a
   * font's metrics are unread or don't state the height.
   */
  get matchedSize(): number | undefined {
    const { match, variants } = this.state;
    if (!this.comparing || match === "off") return undefined;

    const a = this.info("a")?.metrics;
    const b = this.info("b")?.metrics;

    return a && b && matchedSize(variants.a.size, a, b, match);
  }

  /** The font size a variant is set in: its own, or B's matched one. */
  size(id: VariantId): number {
    return (id === "b" && this.matchedSize) || this.state.variants[id].size;
  }

  /** The variants on screen: none while no mode shows the store. */
  get visible(): readonly VariantId[] {
    if (this.comparing) return VARIANT_IDS;

    return this.mode ? [this.specimen] : [];
  }

  /** Axis tags of the fonts on screen, in first-seen order. */
  get axisTags(): string[] {
    const tags = this.visible.flatMap(
      (id) => this.font(id)?.axes.map((axis) => axis.tag) ?? [],
    );

    return [...new Set(tags)];
  }

  /**
   * The font a variant renders in. `undefined` while it has none: its
   * saved family is still on its way, or couldn't be had; `loading`
   * tells the two apart.
   */
  font(id: VariantId): LoadedFont | undefined {
    return this.loaded.get(this.state.variants[id].fontId);
  }

  /**
   * How `text` stands in a variant's font: `loading` while a family is
   * on its way to the variant, or a face the text needs is; `failed`
   * with no font to draw with; else `ready`.
   */
  fontState(id: VariantId, text: string): FontState {
    if (this.loading[id] !== undefined) return "loading";

    const font = this.font(id);
    if (!font) return "failed";

    const css = fontCss(font, this.state.variants[id].axes);

    return this.fonts.textState(
      {
        family: font.family,
        weight: css["font-weight"],
        style: css["font-style"],
      },
      text,
    );
  }

  /** Name of a variant's family, whether its font is here or not. */
  fontName(id: VariantId): string {
    return this.font(id)?.label ?? this.nameOf(this.state.variants[id].fontId);
  }

  axis(id: VariantId, tag: string): FontAxis | undefined {
    return this.font(id)?.axes.find((axis) => axis.tag === tag);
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
      return clamp(this.size(id), axis.min, axis.max);
    }

    return variant.axes[tag] ?? 0;
  }

  isLinked(key: string): boolean {
    return this.state.links[key] ?? true;
  }

  /**
   * Whether A and B can trade places: both are on screen, and no font
   * is still on its way to one of them.
   */
  get swappable(): boolean {
    return this.comparing && VARIANT_IDS.every((id) => !this.loading[id]);
  }

  /** Name of the family on its way to a variant, if one is. */
  loadingName(id: VariantId): string | undefined {
    const fontId = this.loading[id];
    if (fontId === undefined) return undefined;

    return this.fonts.catalog.get(fontId)?.name ?? "Loading…";
  }

  /**
   * The style a static family lacks at a variant's weight and slant,
   * e.g. `No italic at 700`. The browser then shows the nearest face
   * it has; nothing is synthesized.
   */
  missingStyle(id: VariantId): string | undefined {
    const family = this.fonts.catalog.get(this.state.variants[id].fontId);

    // Only separate faces can be missing: an axis covers its range
    const snaps = (tag: string): boolean => !!this.axis(id, tag)?.stops;
    if (!family || !snaps("wght") || !snaps("ital")) return undefined;

    const { wght, ital } = this.state.variants[id].axes;
    const italic = ital >= 0.5;
    const faces = italic ? family.italics : family.weights;

    if (faces.includes(wght)) return undefined;

    return `No ${italic ? "italic" : "upright"} at ${wght}`;
  }

  /**
   * The face a variant draws with: which of its family's font files.
   * A drag along a variation axis stays on one face.
   */
  face(id: VariantId): FaceStyle {
    const family = this.fonts.catalog.get(this.state.variants[id].fontId);
    if (!family) return { italic: false };

    return faceStyle(family, this.state.variants[id].axes);
  }

  /**
   * One variant per face on screen: A alone while B draws with the
   * same font files, both when their fonts or faces differ.
   */
  get faces(): readonly VariantId[] {
    const key = (id: VariantId): string =>
      infoKey(this.state.variants[id].fontId, this.face(id));

    return this.visible.filter(
      (id, i, visible) =>
        visible.findIndex((one) => key(one) === key(id)) === i,
    );
  }

  /**
   * Whether the character view can filter by coverage: A and B are on
   * screen, drawing with different faces.
   */
  get filtersCharacters(): boolean {
    return this.faces.length > 1;
  }

  /** The characters the character view lists: all, unless it filters. */
  get characterFilter(): CharacterFilter {
    return this.filtersCharacters ? this.state.characters : "all";
  }

  /**
   * What the font files of a variant's face say: names, metrics,
   * features, characters. Asking starts the read; the answer shows up
   * here once it is in.
   *
   * The files at hand are read. A web font's files for scripts no
   * text has needed are fetched only with `whole`; until they are in,
   * the part that is known is returned.
   */
  info(id: VariantId, whole = false): KnownInfo {
    // No font to read: it is on its way, or couldn't be had
    if (!this.font(id)) return this.loading[id] ? undefined : null;

    const { fontId } = this.state.variants[id];
    const style = this.face(id);

    const key = infoKey(fontId, style);
    const known = this.infos.get(key);

    if (!known || (whole && known.unread > 0)) {
      const needsAll = !!known && whole;

      if (this.unreadable.has(readKey(key, needsAll))) return known ?? null;

      void this.read(fontId, style, needsAll);
    }

    return known;
  }

  /** The feature choices a variant's text is set with. */
  features(id: VariantId): Record<string, boolean> {
    return this.state.variants[id].features;
  }

  // --- View ----------------------------------------------------------

  setText(text: string): void {
    this.state.text = text;
    this.save();
  }

  setCharacters(filter: CharacterFilter): void {
    this.state.characters = filter;
    this.save();
  }

  /** Go on to the next character filter, back to `all` after the last. */
  cycleCharacters(): void {
    const next = CHARACTER_FILTERS.indexOf(this.state.characters) + 1;

    this.setCharacters(CHARACTER_FILTERS[next % CHARACTER_FILTERS.length]);
  }

  /** Put a variant on Specimen. */
  setSpecimen(id: VariantId): void {
    this.specimen = id;
  }

  setCompare(mode: CompareMode): void {
    this.state.compare = mode;
    this.solo = null;
    this.save();
  }

  setSplit(direction: SplitDirection): void {
    this.state.split = direction;
    this.save();
  }

  setOverlay(style: OverlayStyle): void {
    this.state.overlay = style;
    this.solo = null;
    this.save();
  }

  /**
   * Show one variant alone in the overlay's place, or the overlay
   * again when that variant is the one alone already.
   */
  toggleSolo(id: VariantId): void {
    if (!this.overlaid) return;

    this.solo = this.solo === id ? null : id;
  }

  setAlign(mode: AlignMode): void {
    this.state.align = mode;
    this.save();
  }

  setMatch(match: SizeMatch): void {
    this.state.match = match;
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

      if (key === FONT_KEY) this.shareFont();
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

  setSize(id: VariantId, size: number): void {
    const { min, max } = SIZE_LIMITS;

    for (const target of this.targets(SIZE_KEY, id)) {
      this.state.variants[target].size = clamp(size, min, max);
    }

    this.save();
  }

  /**
   * Set an axis on every target whose font has it: within its range,
   * or on the nearest stop of a static family.
   */
  setAxis(id: VariantId, tag: string, value: number): void {
    for (const target of this.targets(axisKey(tag), id)) {
      const axis = this.axis(target, tag);
      if (!axis) continue;

      this.state.variants[target].axes[tag] = snapToAxis(axis, value);
    }

    this.save();
  }

  /**
   * Move the size by `step` px. A linked knob keeps one value, as
   * when it is dragged; unlinked, each variant on screen moves from
   * where it is, which keeps their difference.
   */
  nudgeSize(step: number): void {
    for (const id of this.nudged(SIZE_KEY, this.visible)) {
      this.setSize(id, this.state.variants[id].size + step);
    }
  }

  /**
   * Move an axis by `step`, on the variants `nudgeSize` would move.
   * A static family goes to its next stop in that direction instead.
   */
  nudgeAxis(tag: string, step: number): void {
    const able = this.visible.filter((id) => this.axis(id, tag));

    for (const id of this.nudged(axisKey(tag), able)) {
      const { stops } = this.axis(id, tag)!;
      const value = this.state.variants[id].axes[tag];

      this.setAxis(
        id,
        tag,
        stops ? neighbour(stops, value, step) : value + step,
      );
    }
  }

  /**
   * Trade A's and B's settings. The links stay: a linked knob holds
   * the same value on both sides anyway.
   */
  swap(): void {
    if (!this.swappable) return;

    const { variants } = this.state;

    [variants.a, variants.b] = [variants.b, variants.a];
    this.save();
  }

  setAutoOpsz(id: VariantId, auto: boolean): void {
    for (const target of this.targets(axisKey("opsz"), id)) {
      this.state.variants[target].autoOpsz = auto;
    }

    this.save();
  }

  /**
   * Force a feature on or off, or hand it back to the font's default.
   *
   * @param on - `undefined` for the default.
   */
  setFeature(id: VariantId, tag: string, on: boolean | undefined): void {
    const { features } = this.state.variants[id];

    if (on === undefined) delete features[tag];
    else features[tag] = on;

    this.save();
  }

  /** Hand every feature back to the font's default. */
  resetFeatures(id: VariantId): void {
    this.state.variants[id].features = {};
    this.save();
  }

  /**
   * The other variant's feature choices, as far as this variant's font
   * has those features; all of them while its features aren't read.
   */
  otherFeatures(id: VariantId): Record<string, boolean> {
    const theirs = this.features(otherVariant(id));
    const tags = this.info(id)?.features.map((feature) => feature.tag);

    return Object.fromEntries(
      Object.entries(theirs).filter(([tag]) => !tags || tags.includes(tag)),
    );
  }

  /** Make a variant's feature choices those of the other variant. */
  copyFeatures(id: VariantId): void {
    this.state.variants[id].features = this.otherFeatures(id);
    this.save();
  }

  /**
   * Move a variant to a named instance of its font, e.g. `Semibold
   * Display`. An instance says where `opsz` is, so the browser stops
   * picking it.
   *
   * @param coordinates - Axis tag → value, for every axis of the font.
   */
  applyInstance(id: VariantId, coordinates: Record<string, number>): void {
    if ("opsz" in coordinates) this.setAutoOpsz(id, false);

    for (const [tag, value] of Object.entries(coordinates)) {
      this.setAxis(id, tag, value);
    }
  }

  // --- Fonts ---------------------------------------------------------

  /**
   * Load a family and put it on the variants the font knob writes
   * to: `id`, or both while the knob is linked.
   */
  async pickFont(id: VariantId, familyId: string): Promise<void> {
    const font = await this.apply(this.targets(FONT_KEY, id), familyId);

    if (font) this.announce(font);
  }

  /**
   * Put a family on one variant from outside the panel, e.g. from
   * the Library. B gets it alone; A shares it with B while the font
   * knob is linked.
   */
  openFont(id: VariantId, familyId: string): Promise<void> {
    if (id === "b") this.separateFont();

    return this.pickFont(id, familyId);
  }

  /** Give B a font knob of its own: the family unlinked. */
  separateFont(): void {
    this.state.links[FONT_KEY] = false;
    this.save();
  }

  async addFontFile(file: File): Promise<void> {
    await this.adopt(file.name, () => this.fonts.addFile(file));
  }

  async addFontUrl(url: string): Promise<void> {
    await this.adopt(url, () => this.fonts.addUrl(url));
  }

  // --- Internals -----------------------------------------------------

  /**
   * Add a font of the user's own and show it. A new one goes onto A;
   * one loaded again, say after a rebuild, is swapped in wherever it
   * is used.
   *
   * @param source - What to call it if it fails: a file name or URL.
   */
  private async adopt(
    source: string,
    add: () => Promise<{ id: string }>,
  ): Promise<void> {
    try {
      const { id } = await add();
      const known = this.loaded.has(id);

      const font = await this.fonts.load(id);
      this.loaded.set(id, font);

      // A file loaded again may be another font under the same name
      this.forgetInfo((fontId) => fontId === id);

      if (!known) {
        for (const target of this.targets(FONT_KEY, "a")) {
          this.state.variants[target].fontId = id;
        }
      }

      this.fit();
      this.fonts.touch(id);
      this.announce(font);
      this.save();
    } catch (error) {
      this.fail(source, error);
    }
  }

  /**
   * Load a family, then switch `targets` to it. A target that was
   * sent elsewhere in the meantime is left alone.
   *
   * @returns The font, or `null` if it couldn't be loaded.
   */
  private async apply(
    targets: readonly VariantId[],
    familyId: string,
  ): Promise<LoadedFont | null> {
    for (const target of targets) this.loading[target] = familyId;
    this.claim();

    /** The targets still waiting for this family, now released. */
    const settle = (): VariantId[] => {
      const waiting = targets.filter((id) => this.loading[id] === familyId);
      for (const target of waiting) delete this.loading[target];

      return waiting;
    };

    try {
      const font = await this.fonts.load(familyId);
      this.loaded.set(font.id, font);

      for (const target of settle()) {
        this.state.variants[target].fontId = font.id;
      }

      this.fit();
      this.fonts.touch(font.id);
      this.save();

      return font;
    } catch (error) {
      settle();
      this.claim();

      const gone = !this.fonts.catalog.get(familyId);
      this.fail(this.nameOf(familyId), gone ? GONE : error);

      return null;
    }
  }

  /**
   * Load the fonts the saved variants name. A variant whose family
   * can't be had goes to the default one, as a fresh store starts.
   */
  private async restore(): Promise<void> {
    const wanted = new Map<string, VariantId[]>();

    for (const id of VARIANT_IDS) {
      const { fontId } = this.state.variants[id];
      if (this.loaded.has(fontId)) continue;

      wanted.set(fontId, [...(wanted.get(fontId) ?? []), id]);
    }

    await Promise.all(
      [...wanted].map(async ([fontId, targets]) => {
        const font = await this.apply(targets, fontId);
        if (font || fontId === DEFAULT_FONT_ID) return;

        // Unless a font was picked for it in the meantime
        const stranded = targets.filter(
          (id) =>
            this.state.variants[id].fontId === fontId && !this.loading[id],
        );
        if (stranded.length === 0) return;

        for (const id of stranded) {
          this.state.variants[id].fontId = DEFAULT_FONT_ID;
        }

        this.save();
        await this.apply(stranded, DEFAULT_FONT_ID);
      }),
    );
  }

  /** A family's name; for one the catalog lacks, its id's slug. */
  private nameOf(familyId: string): string {
    return (
      this.fonts.catalog.get(familyId)?.name ??
      familyId.slice(familyId.indexOf(":") + 1)
    );
  }

  /** Put A's font on B, a font still on its way to A included. */
  private shareFont(): void {
    const { a, b } = this.state.variants;

    b.fontId = a.fontId;

    if (this.loading.a === undefined) delete this.loading.b;
    else this.loading.b = this.loading.a;
  }

  /**
   * Read a face's font information and keep it, unless its font left
   * both variants in the meantime.
   */
  private async read(
    fontId: string,
    style: FaceStyle,
    whole: boolean,
  ): Promise<void> {
    const key = infoKey(fontId, style);
    const job = readKey(key, whole);

    if (this.asked.has(job)) return;
    this.asked.add(job);

    try {
      const info = await this.fonts.info(fontId, style, whole);

      if (this.asked.has(job)) this.infos.set(key, info);
    } catch {
      if (this.asked.has(job)) this.unreadable.add(job);
    }
  }

  /** Drop what was read of the fonts `gone` picks, by family id. */
  private forgetInfo(gone: (fontId: string) => boolean): void {
    const of = (key: string): boolean => gone(key.slice(0, key.indexOf("|")));

    for (const key of [...this.infos.keys()]) {
      if (of(key)) this.infos.delete(key);
    }

    for (const job of [...this.asked]) {
      if (!of(job)) continue;

      this.asked.delete(job);
      this.unreadable.delete(job);
    }
  }

  private announce(font: LoadedFont): void {
    this.notice = {
      text: `${font.label}: ${describeAxes(font)}`,
      failed: false,
    };
  }

  private fail(name: string, error: unknown): void {
    this.notice = {
      text: `Couldn't load ${name}. ${reasonOf(error)}`,
      failed: true,
    };
  }

  /** The variants a write to `key` on `id` lands on. */
  private targets(key: string, id: VariantId): readonly VariantId[] {
    return this.isLinked(key) ? VARIANT_IDS : [id];
  }

  /**
   * The variants a nudge of `key` starts from: the first of `able`
   * for both while the knob is linked, as its shared lane does, else
   * each of them.
   */
  private nudged(
    key: string,
    able: readonly VariantId[],
  ): readonly VariantId[] {
    return this.isLinked(key) ? able.slice(0, 1) : able;
  }

  /**
   * Pull every variant back inside what its font allows, and claim
   * the fonts they end up on. For changes of font or links only: a
   * knob drag fits its own value.
   */
  private fit(): void {
    for (const id of VARIANT_IDS) {
      const variant = this.state.variants[id];
      const font = this.font(id);

      // Its font is on its way, or couldn't be had: the values wait
      if (!font) continue;

      const axes: Record<string, number> = {};
      for (const axis of font.axes) {
        const value = variant.axes[axis.tag] ?? axis.default;
        axes[axis.tag] = snapToAxis(axis, value);
      }

      variant.axes = axes;
      variant.size = clamp(variant.size, SIZE_LIMITS.min, SIZE_LIMITS.max);
    }

    this.claim();
  }

  /**
   * Tell the fonts which families the variants show or wait for. Any
   * other may be released from now on, so its loaded font goes too.
   */
  private claim(): void {
    const used = new Set<string>();

    for (const id of VARIANT_IDS) {
      const coming = this.loading[id];

      used.add(this.state.variants[id].fontId);
      if (coming !== undefined) used.add(coming);
    }

    this.fonts.claim(this, [...used]);

    for (const id of this.loaded.keys()) {
      if (!used.has(id)) this.loaded.delete(id);
    }

    this.forgetInfo((id) => !used.has(id));
  }
}

/** B for A, A for B. */
export function otherVariant(id: VariantId): VariantId {
  return id === "a" ? "b" : "a";
}

/** Tells the faces of the fonts in use apart: `<family id>|<face>`. */
function infoKey(fontId: string, style: FaceStyle): string {
  return `${fontId}|${faceKey(style)}`;
}

/** Tells the reads of one face apart: its part at hand, or all of it. */
function readKey(key: string, whole: boolean): string {
  return `${key}|${whole ? "whole" : "part"}`;
}

/** The stop next to `value` in the direction of `step`, if any. */
function neighbour(
  stops: readonly number[],
  value: number,
  step: number,
): number {
  const next =
    step > 0
      ? stops.find((stop) => stop > value)
      : stops.findLast((stop) => stop < value);

  return next ?? value;
}

/** Why a load failed, in words a person can act on. */
function reasonOf(error: unknown): string {
  // What `fetch` throws when the request never got an answer
  if (error instanceof TypeError) return "The network request failed.";

  return error instanceof Error ? error.message : String(error);
}

/** Short knob summary, e.g. `wght 100–900, opsz 14–32`. */
function describeAxes(font: LoadedFont): string {
  if (font.axes.length === 0) return "one style, no axes";

  return font.axes
    .map((axis) =>
      axis.stops
        ? `${axis.tag} ${axis.stops.join("/")}`
        : `${axis.tag} ${axis.min}–${axis.max}`,
    )
    .join(", ");
}
