/**
 * The layers that Font, Compare and Characters show three ways, and the
 * store that mutates and persists them.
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
import { sameChoices } from "./features";
import { DEFAULT_TEXT } from "./samples";

// ---------------------------------------------------------------------
// Model
// ---------------------------------------------------------------------

/**
 * A layer's own id: a serial number from 1, the next one up for a new
 * layer. It stays with the layer through a reorder, so that its elements and
 * its font do too.
 */
export type LayerId = number;

/**
 * The letters of the layers, by place in the list: the top one is
 * always `Z`. A letter is the key that selects its layer (the row
 * `Z` `X` `C` `V`, under one hand), so a badge is its own shortcut
 * hint. Each picks its colour, `--layer-<letter>`. A reorder or a
 * removal letters the layers again; see {@link InspectStore.letter}.
 */
export const LAYER_LETTERS = ["Z", "X", "C", "V"] as const;

export type LayerLetter = (typeof LAYER_LETTERS)[number];

/**
 * The most layers at once. Past it, a knob drag over a 2.6k-character
 * sample, aligned by words, no longer holds 60 fps.
 */
export const LAYER_LIMIT = LAYER_LETTERS.length;

/**
 * A place a family can be put, as the Library offers it: a layer, or
 * the next free letter. `action` is what a press on it does for the
 * family; see {@link InspectStore.slots}.
 */
export type Slot =
  | { letter: LayerLetter; action: "add" }
  | { letter: LayerLetter; action: "replace" | "remove"; layer: LayerId };

/**
 * The modes that show the store, each a view of the same layers: the
 * selected layer's text, every visible layer's text, every visible
 * layer's characters.
 */
export type InspectMode = "font" | "compare" | "characters";

/** How Compare and Characters lay the layers out: apart, or overlaid. */
export type CompareMode = "split" | "overlay";
export type SplitDirection = "columns" | "rows";
export type OverlayStyle = "tint" | "difference";

/** How the stage lays the layers out: one alone, as Font shows it, or
 * as Compare and Characters do. */
export type StageLayout = "single" | "split" | OverlayStyle;

/** The character filter that keeps what one layer alone has. */
export type OnlyFilter = `only-${Lowercase<LayerLetter>}`;

/**
 * Which characters the character view lists while its layers draw
 * with different fonts: every one, those every layer has, those some
 * layer lacks, or those one layer alone has, by its letter.
 */
export type CharacterFilter = "all" | "common" | "gaps" | OnlyFilter;

/** The filters that speak of no layer, in the order a cycle starts. */
const SHARED_FILTERS = ["all", "common", "gaps"] as const;

const ONLY = "only-";

/** The filter for what the layer lettered `letter` alone has. */
export const onlyFilter = (letter: LayerLetter): OnlyFilter =>
  `${ONLY}${letter.toLowerCase() as Lowercase<LayerLetter>}`;

/** The letter an only-filter speaks of; none for the other filters. */
export function onlyLetter(filter: CharacterFilter): LayerLetter | undefined {
  if (!filter.startsWith(ONLY)) return undefined;

  return filter.slice(ONLY.length).toUpperCase() as LayerLetter;
}

/** One font in the list, with the values it is set in. */
export interface Layer {
  id: LayerId;
  /** Catalog id of its family, e.g. `google:roboto-flex`. */
  fontId: string;
  /** Font size in CSS px. */
  size: number;
  /** Axis tag → value, for every knob axis of the layer's font. */
  axes: Record<string, number>;
  /** Let the browser derive `opsz` from the font size. */
  autoOpsz: boolean;
  /**
   * OpenType feature tag → forced on or off. A feature left at its
   * default has no entry.
   */
  features: Record<string, boolean>;
  /** Compare and Characters draw it. */
  visible: boolean;
}

/** Everything that survives a reload. */
export interface InspectState {
  version: typeof STATE_VERSION;
  text: string;
  /** What the character view lists. */
  characters: CharacterFilter;
  compare: CompareMode;
  /** How the split lays the layers out. */
  split: SplitDirection;
  overlay: OverlayStyle;
  /** How the layers' texts are laid against each other in Compare. */
  align: AlignMode;
  /** The height every layer shares with the reference, in Compare. */
  match: SizeMatch;
  /** Knob key → whether every layer shares its value. Missing: linked. */
  links: Record<string, boolean>;
  /** Top of the list first: first in a split, on top in an overlay. */
  layers: Layer[];
  /** The layer the knobs show; `null` only with no layers. */
  selected: LayerId | null;
  /** Panel width in CSS px. */
  panelWidth: number;
  /** Panel section id → whether it is collapsed. Missing: open. */
  collapsed: Record<string, boolean>;
}

/**
 * What a layer's font files say, as far as it is known.
 *
 * - `undefined`: not read yet; it is on its way.
 * - `null`: the files couldn't be had or read.
 */
export type KnownInfo = FaceInfo | null | undefined;

const STATE_VERSION = 10;
const STORAGE_KEY = "fontex:inspect";

/**
 * The family a fresh store shows, and where a layer goes whose saved
 * family can't be had: the curated Inter. It comes over the network
 * once, then from the font cache.
 */
export const DEFAULT_FONT_ID = "registry:inter";

// Why a saved font isn't in the catalog: a file dropped in another
// session, or a family its source no longer lists
const GONE = new Error("It is no longer in the catalog.");

export const SIZE_LIMITS = { min: 6, max: 320 } as const;

export const PANEL_LIMITS = { min: 264, max: 560 } as const;

const DEFAULT_SIZE = 28;

// Knob key of the size, as used in `InspectState.links`
export const SIZE_KEY = "size";

// Panel section ids, as used in `InspectState.collapsed`
export const ALIGN_SECTION = "align";
export const ABOUT_SECTION = "about";
export const FEATURES_SECTION = "features";

/** Section id of a group of the feature list. */
export function featureGroupSection(group: string): string {
  return `${FEATURES_SECTION}:${group}`;
}

/** Knob key of a variation axis. */
export function axisKey(tag: string): string {
  return `axis:${tag}`;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function defaultState(): InspectState {
  const layer = (id: LayerId, autoOpsz: boolean): Layer => ({
    id,
    fontId: DEFAULT_FONT_ID,
    size: DEFAULT_SIZE,
    axes: {},
    autoOpsz,
    features: {},
    visible: true,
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

    // Start with something to compare: auto against the axis default
    links: { [axisKey("opsz")]: false },
    layers: [layer(1, true), layer(2, false)],
    selected: 1,

    panelWidth: 304,

    // Reference material starts closed: the knobs come first
    collapsed: {
      [FEATURES_SECTION]: true,
      [featureGroupSection("other")]: true,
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
 * Owns the layers. Every write goes through a method here; components
 * read `state` and the getters, which are reactive. What the getters
 * say about the screen follows the mode showing the store.
 *
 * A layer names its family by catalog id. Loading one takes a moment:
 * until it is here the layer keeps showing what it had, and `loading`
 * says what is coming. After a reload, or for a new layer, it has
 * nothing to show until its font is in: see {@link InspectStore.font}.
 */
export class InspectStore {
  readonly state: InspectState;

  /**
   * Why the last font load failed, for the panel; `null` before any
   * failed, or once a load has gone through since.
   */
  failure: string | null = $state(null);

  /** Layer → id of the family on its way to it. */
  readonly loading: Partial<Record<LayerId, string>> = $state({});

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

  /** New layers whose first font is still on its way. */
  private readonly adding = new Set<LayerId>();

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

    // A selection always names a layer while there is one
    const { layers, selected } = this.state;
    if (!layers.some((layer) => layer.id === selected)) {
      this.state.selected = layers[0]?.id ?? null;
    }

    this.restored = this.restore();
  }

  // --- Reads: layers -------------------------------------------------

  get layers(): readonly Layer[] {
    return this.state.layers;
  }

  /** A layer by id; `undefined` once it is removed. */
  layer(id: LayerId): Layer | undefined {
    return this.state.layers.find((layer) => layer.id === id);
  }

  /** The layer the knobs show, if there is one. */
  get selected(): LayerId | null {
    return this.state.selected;
  }

  /**
   * A layer's letter: its place in the list, hidden or not, `Z` on top.
   * `undefined` once it is removed. Whatever shows a letter or a colour
   * asks here, or {@link colour}.
   */
  letter(id: LayerId): LayerLetter | undefined {
    return LAYER_LETTERS[this.indexOf(id)];
  }

  /** A layer's colour, its letter's, as a CSS value: `var(--layer-z)`. */
  colour(id: LayerId): string | undefined {
    const letter = this.letter(id);

    return letter && `var(--layer-${letter.toLowerCase()})`;
  }

  /**
   * Every layer, oldest first: the fixed order for elements that a
   * reorder must not move or build again.
   */
  get byAge(): readonly LayerId[] {
    return this.state.layers.map((layer) => layer.id).sort((a, b) => a - b);
  }

  /** Whether no layer can be added: the list holds {@link LAYER_LIMIT}. */
  get full(): boolean {
    return this.state.layers.length >= LAYER_LIMIT;
  }

  /** Every family on a layer, once, in list order. */
  get families(): string[] {
    return [...new Set(this.state.layers.map((layer) => layer.fontId))];
  }

  /**
   * The slots a family can be put on: every layer, by its letter, then
   * the next free letter while there is room. Two layers give `Z` `X`
   * `C`. A layer that holds the family is taken off by a press; any
   * other gets the family in place of its font.
   */
  slots(familyId: string): Slot[] {
    const slots: Slot[] = this.state.layers.map((layer, index) => ({
      letter: LAYER_LETTERS[index],
      action: layer.fontId === familyId ? "remove" : "replace",
      layer: layer.id,
    }));

    if (!this.full) {
      slots.push({ letter: LAYER_LETTERS[slots.length], action: "add" });
    }

    return slots;
  }

  // --- Reads: the screen ---------------------------------------------

  /** The mode showing the store, if one is. */
  get mode(): InspectMode | null {
    return this.shown();
  }

  /** Whether every visible layer is on screen: Compare, Characters. */
  get comparing(): boolean {
    return this.mode === "compare" || this.mode === "characters";
  }

  /** Whether the layers are on screen on top of each other. */
  get overlaid(): boolean {
    return this.comparing && this.state.compare === "overlay";
  }

  get layout(): StageLayout {
    if (!this.comparing) return "single";

    return this.state.compare === "split" ? "split" : this.state.overlay;
  }

  /** How the sample is aligned: each layer on its own but in Compare. */
  get alignment(): AlignMode {
    return this.mode === "compare" ? this.state.align : "natural";
  }

  /**
   * The layers the panel speaks for, in list order: every visible one
   * while comparing, the selected one in Font, none while no mode
   * shows the store.
   */
  get visible(): readonly LayerId[] {
    if (this.comparing) {
      return this.state.layers.flatMap((layer) =>
        layer.visible ? [layer.id] : [],
      );
    }

    const { selected } = this.state;

    return this.mode && selected !== null ? [selected] : [];
  }

  /**
   * The layers the stage draws: the visible ones, but the top two in
   * Difference, which compares pairs.
   */
  get drawn(): readonly LayerId[] {
    const { visible } = this;

    return this.layout === "difference" ? visible.slice(0, 2) : visible;
  }

  /**
   * The layer that size matching and the overlays measure the others
   * by: the first visible one, while comparing.
   */
  get reference(): LayerId | undefined {
    return this.comparing ? this.visible[0] : undefined;
  }

  /** Axis tags of the fonts on screen, in first-seen order. */
  get axisTags(): string[] {
    const tags = this.visible.flatMap(
      (id) => this.font(id)?.axes.map((axis) => axis.tag) ?? [],
    );

    return [...new Set(tags)];
  }

  /**
   * The size that size matching sets a layer in, so that it stands as
   * tall as the reference. `undefined` while matching is off, for the
   * reference itself, or while a font's metrics are unread or don't
   * state the height.
   */
  matchedSize(id: LayerId): number | undefined {
    const { match } = this.state;
    const reference = this.reference;

    if (match === "off" || !reference || reference === id) return undefined;

    const own = this.info(id)?.metrics;
    const theirs = this.info(reference)?.metrics;

    return (
      own &&
      theirs &&
      matchedSize(this.layer(reference)!.size, theirs, own, match)
    );
  }

  /** The font size a layer is set in: its own, or its matched one. */
  size(id: LayerId): number {
    return this.matchedSize(id) ?? this.layer(id)?.size ?? DEFAULT_SIZE;
  }

  /**
   * The font a layer renders in. `undefined` while it has none: its
   * family is still on its way, or couldn't be had; `loading` tells
   * the two apart.
   */
  font(id: LayerId): LoadedFont | undefined {
    const layer = this.layer(id);

    return layer && this.loaded.get(layer.fontId);
  }

  /**
   * How `text` stands in a layer's font: `loading` while a family is
   * on its way to the layer, or a face the text needs is; `failed`
   * with no font to draw with; else `ready`.
   */
  fontState(id: LayerId, text: string): FontState {
    if (this.loading[id] !== undefined) return "loading";

    const font = this.font(id);
    if (!font) return "failed";

    const css = fontCss(font, this.layer(id)!.axes);

    return this.fonts.textState(
      {
        family: font.family,
        weight: css["font-weight"],
        style: css["font-style"],
      },
      text,
    );
  }

  /** Name of a layer's family, whether its font is here or not. */
  fontName(id: LayerId): string {
    const layer = this.layer(id);

    return this.font(id)?.label ?? (layer ? this.nameOf(layer.fontId) : "");
  }

  axis(id: LayerId, tag: string): FontAxis | undefined {
    return this.font(id)?.axes.find((axis) => axis.tag === tag);
  }

  /** Whether `id` leaves `opsz` to the browser. */
  usesAutoOpsz(id: LayerId): boolean {
    return !!this.layer(id)?.autoOpsz && !!this.axis(id, "opsz");
  }

  /** The value the browser renders with, auto `opsz` included. */
  axisValue(id: LayerId, tag: string): number {
    const axis = this.axis(id, tag);

    if (axis && tag === "opsz" && this.usesAutoOpsz(id)) {
      return clamp(this.size(id), axis.min, axis.max);
    }

    return this.layer(id)?.axes[tag] ?? 0;
  }

  isLinked(key: string): boolean {
    return this.state.links[key] ?? true;
  }

  /** Name of the family on its way to a layer, if one is. */
  loadingName(id: LayerId): string | undefined {
    const fontId = this.loading[id];
    if (fontId === undefined) return undefined;

    return this.fonts.catalog.get(fontId)?.name ?? "Loading…";
  }

  /**
   * The style a static family lacks at a layer's weight and slant,
   * e.g. `No italic at 700`. The browser then shows the nearest face
   * it has; nothing is synthesized.
   */
  missingStyle(id: LayerId): string | undefined {
    const layer = this.layer(id);
    const family = layer && this.fonts.catalog.get(layer.fontId);

    // Only separate faces can be missing: an axis covers its range
    const snaps = (tag: string): boolean => !!this.axis(id, tag)?.stops;
    if (!family || !snaps("wght") || !snaps("ital")) return undefined;

    const { wght, ital } = layer.axes;
    const italic = ital >= 0.5;
    const faces = italic ? family.italics : family.weights;

    if (faces.includes(wght)) return undefined;

    return `No ${italic ? "italic" : "upright"} at ${wght}`;
  }

  /**
   * The face a layer draws with: which of its family's font files. A
   * drag along a variation axis stays on one face.
   */
  face(id: LayerId): FaceStyle {
    const layer = this.layer(id);
    const family = layer && this.fonts.catalog.get(layer.fontId);
    if (!family) return { italic: false };

    return faceStyle(family, layer.axes);
  }

  /**
   * One layer per face on screen: of the layers that draw with the
   * same font files, the first.
   */
  get faces(): readonly LayerId[] {
    const key = (id: LayerId): string =>
      infoKey(this.layer(id)!.fontId, this.face(id));

    return this.visible.filter(
      (id, i, visible) =>
        visible.findIndex((one) => key(one) === key(id)) === i,
    );
  }

  /**
   * Whether the character view can filter by coverage: the layers on
   * screen draw with more than one face.
   */
  get filtersCharacters(): boolean {
    return this.faces.length > 1;
  }

  /**
   * The filters the character view offers: the shared ones, then one
   * per face on screen, for what its layer alone has. One face alone
   * has no other to be told from.
   */
  get characterFilters(): readonly CharacterFilter[] {
    const faces = this.filtersCharacters ? this.faces : [];

    return [
      ...SHARED_FILTERS,
      ...faces.map((id) => onlyFilter(this.letter(id)!)),
    ];
  }

  /**
   * The characters the character view lists: all, unless it filters,
   * and by a filter it offers. One of a layer that left the screen
   * waits in the saved state.
   */
  get characterFilter(): CharacterFilter {
    const { characters } = this.state;
    const offered =
      this.filtersCharacters && this.characterFilters.includes(characters);

    return offered ? characters : "all";
  }

  /** The layer an only-filter speaks of; none for the other filters. */
  onlyLayer(filter: CharacterFilter): LayerId | undefined {
    const letter = onlyLetter(filter);

    return this.faces.find((id) => this.letter(id) === letter);
  }

  /**
   * What the font files of a layer's face say: names, metrics,
   * features, characters. Asking starts the read; the answer shows up
   * here once it is in.
   *
   * The files at hand are read. A web font's files for scripts no
   * text has needed are fetched only with `whole`; until they are in,
   * the part that is known is returned.
   */
  info(id: LayerId, whole = false): KnownInfo {
    // No font to read: it is on its way, or couldn't be had
    if (!this.font(id)) return this.loading[id] ? undefined : null;

    const { fontId } = this.layer(id)!;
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

  /** The feature choices a layer's text is set with. */
  features(id: LayerId): Record<string, boolean> {
    return this.layer(id)?.features ?? {};
  }

  /**
   * Whether every other layer holds a layer's feature choices already,
   * as far as its font has those features.
   */
  sharesFeatures(id: LayerId): boolean {
    return this.state.layers.every(
      (other) =>
        other.id === id ||
        sameChoices(
          this.choicesFor(other.id, this.features(id)),
          other.features,
        ),
    );
  }

  // --- Layers --------------------------------------------------------

  /** Make a layer the one the knobs show, and Font. */
  select(id: LayerId): void {
    if (!this.layer(id)) return;

    this.state.selected = id;
    this.save();
  }

  /** Select the layer at `index` of the list, if there is one. */
  selectAt(index: number): void {
    const layer = this.state.layers[index];

    if (layer) this.select(layer.id);
  }

  /** Put a layer at `index` of the list, the others closing up. */
  move(id: LayerId, index: number): void {
    const { layers } = this.state;
    const from = this.indexOf(id);
    const to = clamp(index, 0, layers.length - 1);

    if (from < 0 || from === to) return;

    const [layer] = layers.splice(from, 1);
    layers.splice(to, 0, layer);
    this.save();
  }

  /** Move the selected layer `step` places down the list. */
  moveSelected(step: number): void {
    const { selected } = this.state;
    if (selected === null) return;

    this.move(selected, this.indexOf(selected) + step);
  }

  /** Show or hide a layer in Compare and Characters. */
  setVisible(id: LayerId, visible: boolean): void {
    const layer = this.layer(id);
    if (!layer) return;

    layer.visible = visible;
    this.save();
  }

  toggleVisible(id: LayerId): void {
    this.setVisible(id, !this.layer(id)?.visible);
  }

  /**
   * Add a layer at the bottom of the list with a family on it, and
   * select it. Linked knobs give it their values; the rest start at
   * its font's defaults. A family that can't be loaded takes its new
   * layer away again.
   */
  async addLayer(familyId: string): Promise<void> {
    const id = this.create(familyId);
    if (!id) return;

    this.adding.add(id);
    const font = await this.apply([id], familyId);

    // Unless a font was picked for it in the meantime
    const stranded = this.adding.has(id) && !font && !this.loading[id];
    this.adding.delete(id);

    if (font) this.failure = null;
    if (stranded) this.removeLayer(id);
  }

  /**
   * Take a layer away. The selection moves to the layer that takes its
   * place, or the one above it.
   */
  removeLayer(id: LayerId): void {
    const { layers } = this.state;
    const at = this.indexOf(id);
    if (at < 0) return;

    layers.splice(at, 1);
    delete this.loading[id];
    this.adding.delete(id);

    if (this.state.selected === id) {
      this.state.selected = (layers[at] ?? layers[at - 1])?.id ?? null;
    }

    this.claim();
    this.save();
  }

  /**
   * Press a family's slot at `index` of {@link slots}: add a layer
   * with it, put it on that layer in place of its font, or take that
   * layer away. Past the next free letter, nothing.
   */
  pressSlot(index: number, familyId: string): void {
    const slot = this.slots(familyId)[index];

    switch (slot?.action) {
      case "add":
        void this.addLayer(familyId);
        break;
      case "replace":
        void this.pickFont(slot.layer, familyId);
        break;
      case "remove":
        this.removeLayer(slot.layer);
        break;
    }
  }

  /** Take every layer away. */
  clearLayers(): void {
    for (const { id } of [...this.state.layers]) this.removeLayer(id);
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
    const filters = this.characterFilters;

    // From the saved one; one no longer offered goes back to the first
    const next = filters.indexOf(this.state.characters) + 1;

    this.setCharacters(filters[next % filters.length]);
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

  /**
   * Link or unlink a knob. Linking gives every layer the selected
   * layer's value.
   */
  setLinked(key: string, linked: boolean): void {
    this.state.links[key] = linked;

    const source = this.current;

    if (linked && source) {
      for (const layer of this.state.layers) {
        if (key === SIZE_KEY) layer.size = source.size;

        for (const tag of Object.keys(source.axes)) {
          if (key !== axisKey(tag)) continue;

          layer.axes[tag] = source.axes[tag];
          if (tag === "opsz") layer.autoOpsz = source.autoOpsz;
        }
      }

      this.fit();
    }

    this.save();
  }

  setSize(id: LayerId, size: number): void {
    const { min, max } = SIZE_LIMITS;

    for (const target of this.targets(SIZE_KEY, id)) {
      target.size = clamp(size, min, max);
    }

    this.save();
  }

  /**
   * Set an axis on every target whose font has it: within its range,
   * or on the nearest stop of a static family.
   */
  setAxis(id: LayerId, tag: string, value: number): void {
    for (const target of this.targets(axisKey(tag), id)) {
      const axis = this.axis(target.id, tag);
      if (!axis) continue;

      target.axes[tag] = snapToAxis(axis, value);
    }

    this.save();
  }

  /**
   * Move the selected layer's size by `step` px; every layer's, as
   * one value, while the knob is linked.
   */
  nudgeSize(step: number): void {
    const layer = this.current;

    if (layer) this.setSize(layer.id, layer.size + step);
  }

  /**
   * Move an axis by `step`, as `nudgeSize` moves the size. A static
   * family goes to its next stop in that direction instead. A linked
   * knob starts from the first layer on screen that has the axis when
   * the selected one lacks it, as its row shows.
   */
  nudgeAxis(tag: string, step: number): void {
    const { selected } = this.state;
    const has = (id: LayerId | null): id is LayerId =>
      id !== null && !!this.axis(id, tag);

    const from = has(selected)
      ? selected
      : this.isLinked(axisKey(tag))
        ? this.visible.find(has)
        : undefined;

    if (!from) return;

    const { stops } = this.axis(from, tag)!;
    const value = this.layer(from)!.axes[tag];

    this.setAxis(
      from,
      tag,
      stops ? neighbour(stops, value, step) : value + step,
    );
  }

  setAutoOpsz(id: LayerId, auto: boolean): void {
    for (const target of this.targets(axisKey("opsz"), id)) {
      target.autoOpsz = auto;
    }

    this.save();
  }

  /**
   * Force a feature on or off, or hand it back to the font's default.
   *
   * @param on - `undefined` for the default.
   */
  setFeature(id: LayerId, tag: string, on: boolean | undefined): void {
    const layer = this.layer(id);
    if (!layer) return;

    if (on === undefined) delete layer.features[tag];
    else layer.features[tag] = on;

    this.save();
  }

  /** Hand every feature of a layer back to the font's default. */
  resetFeatures(id: LayerId): void {
    const layer = this.layer(id);
    if (!layer) return;

    layer.features = {};
    this.save();
  }

  /**
   * Give every other layer a layer's feature choices, as far as its
   * own font has those features.
   */
  shareFeatures(id: LayerId): void {
    const choices = this.features(id);

    for (const other of this.state.layers) {
      if (other.id !== id) other.features = this.choicesFor(other.id, choices);
    }

    this.save();
  }

  /**
   * Move a layer to a named instance of its font, e.g. `Semibold
   * Display`. An instance says where `opsz` is, so the browser stops
   * picking it.
   *
   * @param coordinates - Axis tag → value, for every axis of the font.
   */
  applyInstance(id: LayerId, coordinates: Record<string, number>): void {
    if ("opsz" in coordinates) this.setAutoOpsz(id, false);

    for (const [tag, value] of Object.entries(coordinates)) {
      this.setAxis(id, tag, value);
    }
  }

  // --- Fonts ---------------------------------------------------------

  /** Load a family and put it on a layer. */
  async pickFont(id: LayerId, familyId: string): Promise<void> {
    const font = await this.apply([id], familyId);

    if (font) this.failure = null;
  }

  /**
   * Put a family on the selected layer from outside the panel, e.g.
   * from the Library: on a first layer while there is none.
   */
  openFont(familyId: string): Promise<void> {
    const { selected } = this.state;

    return selected
      ? this.pickFont(selected, familyId)
      : this.addLayer(familyId);
  }

  async addFontFile(file: File): Promise<void> {
    await this.adopt(file.name, () => this.fonts.addFile(file));
  }

  async addFontUrl(url: string): Promise<void> {
    await this.adopt(url, () => this.fonts.addUrl(url));
  }

  // --- Internals -----------------------------------------------------

  /** The selected layer, if there is one. */
  private get current(): Layer | undefined {
    const { selected } = this.state;

    return selected === null ? undefined : this.layer(selected);
  }

  private indexOf(id: LayerId | null): number {
    return this.state.layers.findIndex((layer) => layer.id === id);
  }

  /**
   * Make a layer for a family at the bottom of the list and select
   * it; its font isn't asked for. Linked knobs give it the selected
   * layer's values.
   *
   * @returns Its id, the next serial up; `undefined` while the list is
   *   full.
   */
  private create(fontId: string): LayerId | undefined {
    if (this.full) return undefined;

    const id = Math.max(0, ...this.byAge) + 1;

    const source = this.current;

    const axes = Object.fromEntries(
      Object.entries(source?.axes ?? {}).filter(([tag]) =>
        this.isLinked(axisKey(tag)),
      ),
    );

    const linkedOpsz = !!source && this.isLinked(axisKey("opsz"));

    this.state.layers.push({
      id,
      fontId,
      size: source && this.isLinked(SIZE_KEY) ? source.size : DEFAULT_SIZE,
      axes,
      autoOpsz: linkedOpsz ? source.autoOpsz : true,
      features: {},
      visible: true,
    });

    this.state.selected = id;
    this.save();

    return id;
  }

  /**
   * Add a font of the user's own and show it. A new one goes onto a
   * new layer, or the selected one while the list is full; one loaded
   * again, say after a rebuild, is swapped in wherever it is used.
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

      const { selected } = this.state;

      if (!known && !this.create(id) && selected !== null) {
        this.layer(selected)!.fontId = id;
      }

      this.fit();
      this.fonts.touch(id);
      this.failure = null;
      this.save();
    } catch (error) {
      this.fail(source, error);
    }
  }

  /**
   * Load a family, then switch `targets` to it. A target that was
   * sent elsewhere, or removed, in the meantime is left alone.
   *
   * @returns The font, or `null` if it couldn't be loaded.
   */
  private async apply(
    targets: readonly LayerId[],
    familyId: string,
  ): Promise<LoadedFont | null> {
    for (const target of targets) this.loading[target] = familyId;
    this.claim();

    /** The targets still waiting for this family, now released. */
    const settle = (): LayerId[] => {
      const waiting = targets.filter((id) => this.loading[id] === familyId);
      for (const target of waiting) delete this.loading[target];

      return waiting;
    };

    try {
      const font = await this.fonts.load(familyId);
      this.loaded.set(font.id, font);

      for (const target of settle()) {
        const layer = this.layer(target);
        if (layer) layer.fontId = font.id;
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
   * Load the fonts the saved layers name. A layer whose family can't
   * be had goes to the default one, as a fresh store starts.
   */
  private async restore(): Promise<void> {
    const wanted = new Map<string, LayerId[]>();

    for (const { id, fontId } of this.state.layers) {
      if (this.loaded.has(fontId)) continue;

      wanted.set(fontId, [...(wanted.get(fontId) ?? []), id]);
    }

    await Promise.all(
      [...wanted].map(async ([fontId, targets]) => {
        const font = await this.apply(targets, fontId);
        if (font || fontId === DEFAULT_FONT_ID) return;

        // Unless a font was picked for it, or it left, in the meantime
        const stranded = targets.filter(
          (id) => this.layer(id)?.fontId === fontId && !this.loading[id],
        );
        if (stranded.length === 0) return;

        for (const id of stranded) this.layer(id)!.fontId = DEFAULT_FONT_ID;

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

  /** The feature choices of `choices` that a layer's font has. */
  private choicesFor(
    id: LayerId,
    choices: Record<string, boolean>,
  ): Record<string, boolean> {
    // Unread features: every choice comes over
    const tags = this.info(id)?.features.map((feature) => feature.tag);

    return Object.fromEntries(
      Object.entries(choices).filter(([tag]) => !tags || tags.includes(tag)),
    );
  }

  /**
   * Read a face's font information and keep it, unless its font left
   * every layer in the meantime.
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

  private fail(name: string, error: unknown): void {
    this.failure = `Couldn't load ${name}. ${reasonOf(error)}`;
  }

  /** The layers a write to `key` on `id` lands on. */
  private targets(key: string, id: LayerId): Layer[] {
    if (this.isLinked(key)) return this.state.layers;

    const layer = this.layer(id);

    return layer ? [layer] : [];
  }

  /**
   * Pull every layer back inside what its font allows, and claim the
   * fonts they end up on. For changes of font or links only: a knob
   * drag fits its own value.
   */
  private fit(): void {
    for (const layer of this.state.layers) {
      const font = this.loaded.get(layer.fontId);

      // Its font is on its way, or couldn't be had: the values wait
      if (!font) continue;

      const axes: Record<string, number> = {};
      for (const axis of font.axes) {
        const value = layer.axes[axis.tag] ?? axis.default;
        axes[axis.tag] = snapToAxis(axis, value);
      }

      layer.axes = axes;
      layer.size = clamp(layer.size, SIZE_LIMITS.min, SIZE_LIMITS.max);
    }

    this.claim();
  }

  /**
   * Tell the fonts which families the layers show or wait for. Any
   * other may be released from now on, so its loaded font goes too.
   */
  private claim(): void {
    const used = new Set<string>();

    for (const { id, fontId } of this.state.layers) {
      const coming = this.loading[id];

      used.add(fontId);
      if (coming !== undefined) used.add(coming);
    }

    this.fonts.claim(this, [...used]);

    for (const id of this.loaded.keys()) {
      if (!used.has(id)) this.loaded.delete(id);
    }

    this.forgetInfo((id) => !used.has(id));
  }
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
