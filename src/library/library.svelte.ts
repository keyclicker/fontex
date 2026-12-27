/**
 * Library mode state: how the catalog is narrowed, how its fonts are
 * previewed, and the family under inspection. A family's row puts it
 * on the layers' slots; the families on a layer stay on top of the
 * list.
 */

import {
  type Category,
  drawnStyle,
  type Facets,
  type Family,
  type FilterId,
  type Filters,
  type FontClass,
  type PreviewStyle,
  type Query,
  type Rating,
  type RatingRange,
  styleName,
  UNCLASSED,
  UNKNOWN,
  type WeightNeed,
} from "../catalog";
import type { Fonts } from "../fonts/fonts.svelte";
import type { InspectStore } from "../inspect/inspect.svelte";
import { createSaver, loadSaved } from "../persist";

// ---------------------------------------------------------------------
// Model
// ---------------------------------------------------------------------

export type Sort = NonNullable<Query["sort"]>;

/** How a rating filter reads its stars: at least, at most, exactly. */
export type RatingRule = "min" | "max" | "exact";

/** The sign of each rule, as the sidebar and the filter tags show it. */
export const RATING_SIGNS: Record<RatingRule, string> = {
  min: "≥",
  max: "≤",
  exact: "=",
};

/** The rating filter that shows what has no rating yet. */
export const UNRATED: RatingRange = { min: 0, max: 0 };

const BEST_RATING: Rating = 5;
const WORST_RATING: Rating = 1;

/**
 * The ratings a rule lets through at `stars`. No rule lets unrated
 * fonts through: "at most 2" would drown its few in the whole catalog.
 */
export function ratingRange(rule: RatingRule, stars: Rating): RatingRange {
  if (rule === "min") return { min: stars, max: BEST_RATING };
  if (rule === "max") return { min: WORST_RATING, max: stars };

  return { min: stars, max: stars };
}

/**
 * The rule a range reads as, if any; a range two rules give reads as
 * the first of "at least", "exactly", "at most".
 */
export function ratingRule({ min, max }: RatingRange): RatingRule | undefined {
  if (max === 0) return undefined;
  if (max === BEST_RATING) return "min";
  if (min === max) return "exact";
  if (min === WORST_RATING) return "max";

  return undefined;
}

/** The stars a range shows under its rule: the end the rule moves. */
export const ratingStars = (range: RatingRange, rule: RatingRule): Rating =>
  rule === "min" ? range.min : range.max;

/** A rating filter in a few characters, e.g. `★ ≥ 4`. */
function describeRating(range: RatingRange): string {
  if (sameRange(range, UNRATED)) return "Unrated";

  const rule = ratingRule(range);
  if (!rule) return `★ ${range.min}–${range.max}`;

  return `★ ${RATING_SIGNS[rule]} ${ratingStars(range, rule)}`;
}

/** One choice of the class filter. */
export interface ClassChoice {
  value: string;
  label: string;
  /** What it means, in a sentence. */
  hint: string;
}

/** The classes as the sidebar groups them. */
export const CLASS_GROUPS: readonly {
  label: string;
  /** Whether the classes of a branch belong here. */
  has: (branch: FontClass["branch"]) => boolean;
  /** What comes after them: fonts that have no class. */
  rest: readonly ClassChoice[];
}[] = [
  {
    label: "Serif",
    has: (branch) => branch === "serif",
    rest: [
      {
        value: UNCLASSED.serif,
        label: "Other serif",
        hint: "Serif fonts that have no class yet",
      },
    ],
  },
  {
    label: "Sans",
    has: (branch) => branch === "lineal",
    rest: [
      {
        value: UNCLASSED.sans,
        label: "Other sans",
        hint: "Sans serif fonts that have no class yet",
      },
    ],
  },
  {
    label: "Other",
    has: (branch) => !["serif", "lineal"].includes(branch),
    rest: [
      {
        value: UNCLASSED.display,
        label: "Display",
        hint: "Display fonts that have no class yet",
      },
      {
        value: UNKNOWN,
        label: "Unclassified",
        hint:
          "All other fonts that have no class yet: handwriting, " +
          "monospace, symbols, and fonts we know too little about",
      },
    ],
  },
];

/** Names of the categories a source files fonts under. */
export const CATEGORY_LABELS: Record<Category, string> = {
  sans: "Sans serif",
  serif: "Serif",
  mono: "Monospace",
  display: "Display",
  handwriting: "Handwriting",
};

/** Whether two rating ranges are the same; unset is a range too. */
export const sameRange = (a?: RatingRange, b?: RatingRange): boolean =>
  a?.min === b?.min && a?.max === b?.max;

/** Names of the registered variation axes; others go by their tag. */
export const AXIS_LABELS: Record<string, string> = {
  wght: "Weight",
  wdth: "Width",
  opsz: "Optical size",
  slnt: "Slant",
  ital: "Italic",
  GRAD: "Grade",
};

// Script names a capital letter doesn't make
const SCRIPT_LABELS: Record<string, string> = {
  "chinese-hongkong": "Chinese (Hong Kong)",
  "chinese-simplified": "Chinese (Simplified)",
  "chinese-traditional": "Chinese (Traditional)",
  nko: "N’Ko",
  symbols2: "Symbols 2",
};

/** An axis's name, from its tag: `wght` → `Weight`. */
export const axisLabel = (tag: string): string => AXIS_LABELS[tag] ?? tag;

/** A weight by name and number: `Extra light 200`. */
export const weightLabel = (weight: number): string =>
  `${styleName({ weight, italic: false })} ${weight}`;

/** A script's name, from its id: `old-italic` → `Old italic`. */
export function scriptLabel(script: string): string {
  const words = script.replace(/-/g, " ");

  return SCRIPT_LABELS[script] ?? words[0].toUpperCase() + words.slice(1);
}

/** What a set filter says, in a few words, by filter. */
export type FilterWords = Partial<Record<FilterId, string>>;

// The search's id among the things that narrow the list
const SEARCH = "search";

/** One thing that narrows the list: the search, or a set filter. */
export interface Narrowing {
  id: FilterId | typeof SEARCH;
  /** In a few words, e.g. `Garalde, Didone`. */
  label: string;
}

/** Each set filter of `filters` in a few words. */
function describeFilters(filters: Filters, fonts: Fonts): FilterWords {
  const words: FilterWords = {};
  const { sources, rating, list, classes, variable } = filters;
  const { italic, monospace, weights, axes, scripts } = filters;

  if (sources) {
    words.sources = sources
      .map((id) => fonts.source(id)?.label ?? id)
      .join(", ");
  }

  if (rating) words.rating = describeRating(rating);

  if (list) words.list = fonts.userData.list(list)?.name ?? "A list";

  if (classes) {
    words.classes = classes.map((id) => classLabel(id, fonts)).join(", ");
  }

  if (variable !== undefined) {
    words.variable = variable ? "Variable" : "Static";
  }

  if (italic !== undefined) {
    words.italic = italic ? "Italics" : "No italics";
  }

  if (monospace !== undefined) {
    words.monospace = monospace ? "Monospace" : "Not monospace";
  }

  if (weights) words.weights = describeWeights(weights);
  if (axes) words.axes = axes.map(axisLabel).join(", ");
  if (scripts) words.scripts = scripts.map(scriptLabel).join(", ");

  return words;
}

/** The name of a choice of the class filter: a class, or fonts without. */
function classLabel(value: string, fonts: Fonts): string {
  const rest = CLASS_GROUPS.flatMap((group) => group.rest);

  return (
    fonts.classes.find(({ id }) => id === value)?.name ??
    rest.find((choice) => choice.value === value)?.label ??
    value
  );
}

/** `Light 300 to Black 900, 4+ weights`: what the weights must reach. */
function describeWeights({ lightest, boldest, count }: WeightNeed): string {
  const light = lightest && weightLabel(lightest);
  const bold = boldest && weightLabel(boldest);

  const reach =
    light && bold
      ? `${light} to ${bold}`
      : light
        ? `Down to ${light}`
        : bold && `Up to ${bold}`;

  return [reach, count && `${count}+ weights`].filter(Boolean).join(", ");
}

/** Everything that survives a reload. */
export interface LibraryState {
  version: typeof STATE_VERSION;
  /** What the sidebar narrows the list by; the search is apart. */
  filters: Filters;
  sort: Sort;
  /** What every row is set in; empty: the family's own name. */
  previewText: string;
  /** Row font size in CSS px. */
  previewSize: number;
  /** What rows draw in, where the family has it. */
  previewStyle: PreviewStyle;
  /** Id of the family in the detail pane; empty for none. */
  selected: string;
  sidebarWidth: number;
  detailWidth: number;
  /** Section id → whether it is collapsed. Missing: open. */
  collapsed: Record<string, boolean>;
}

const STATE_VERSION = 6;
const STORAGE_KEY = "fontex:library";

export const PREVIEW_SIZE_LIMITS = { min: 12, max: 96 } as const;

/** The preview weight runs over the hundreds a font is named at. */
export const PREVIEW_WEIGHT_LIMITS = {
  min: 100,
  max: 900,
  step: 100,
} as const;

export const SIDEBAR_LIMITS = { min: 176, max: 360 } as const;
export const DETAIL_LIMITS = { min: 264, max: 560 } as const;

// A row's caption line, sample padding and hairline, in CSS px
const ROW_CHROME = 40;

/** The line height of a row's sample, as a multiple of its size. */
export const PREVIEW_LINE_HEIGHT = 1.3;

/** Height of a font row in CSS px, for a preview size. */
export function rowHeight(previewSize: number): number {
  return ROW_CHROME + Math.ceil(previewSize * PREVIEW_LINE_HEIGHT);
}

/**
 * What a row says when a family lacks the preview style: the real
 * style it is drawn in instead, short, and in a sentence.
 */
export function nearestNote(
  family: Family,
  wanted: PreviewStyle,
): { label: string; hint: string } | undefined {
  const drawn = drawnStyle(family, wanted);
  if (drawn.weight === wanted.weight && drawn.italic === wanted.italic) {
    return undefined;
  }

  const name = styleName(drawn);

  return {
    label: `≈ ${name}`,
    hint: `No ${styleName(wanted)}: shown in its nearest style, ${name}`,
  };
}

// How long the preview text or style must hold still before rows
// fetch for it
const PREVIEW_PAUSE_MS = 350;

function defaultState(): LibraryState {
  return {
    version: STATE_VERSION,
    filters: {},
    sort: "popularity",
    previewText: "",
    previewSize: 28,
    previewStyle: { weight: 400, italic: false },
    selected: "",
    sidebarWidth: 208,
    detailWidth: 320,
    collapsed: { axes: true, scripts: true },
  };
}

function clamp(value: number, limits: { min: number; max: number }): number {
  return Math.min(limits.max, Math.max(limits.min, Math.round(value)));
}

/** Whether a filter value narrows nothing: unset, or empty. */
function isEmpty(value: Filters[FilterId]): boolean {
  if (value === undefined) return true;
  if (Array.isArray(value)) return value.length === 0;

  return typeof value === "object" && Object.keys(value).length === 0;
}

// ---------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------

/**
 * Owns the Library state. Every write goes through a method here;
 * components read `state` and the getters, which are reactive.
 */
export class LibraryStore {
  readonly state: LibraryState = $state(
    loadSaved<LibraryState>(STORAGE_KEY, STATE_VERSION) ?? defaultState(),
  );

  /** What the search field holds. Starts empty on every load. */
  text = $state("");

  /**
   * The preview text or style is changing: rows show what they have
   * and wait before fetching, so a drag asks for its last step only.
   */
  settling = $state(false);

  /** The families the list shows, in order. */
  readonly results: Family[] = $derived.by(() =>
    this.fonts.search(this.query),
  );

  /** What each filter's choices would show; see {@link Catalog.facets}. */
  readonly facets: Facets = $derived.by(() => this.fonts.facets(this.query));

  /** The whole catalog, unfiltered: its size, and what is common. */
  readonly everything: Facets = $derived.by(() => this.fonts.facets());

  /** Each set filter in a few words. */
  readonly described: FilterWords = $derived.by(() =>
    describeFilters(this.state.filters, this.fonts),
  );

  /** Rows the list shows at once, for paging; the list keeps it. */
  page = 1;

  private readonly save = createSaver(STORAGE_KEY, () => this.state);
  private pause: ReturnType<typeof setTimeout> | undefined;

  /**
   * @param layers - The layers whose slots a family's row offers.
   */
  constructor(
    private readonly fonts: Fonts,
    readonly layers: InspectStore,
  ) {}

  // --- Reads ---------------------------------------------------------

  /** What the list asks the catalog for. */
  get query(): Query {
    return { ...this.state.filters, text: this.text, sort: this.state.sort };
  }

  /** The family in the detail pane, if the catalog still has it. */
  get selected(): Family | undefined {
    return this.fonts.catalog.get(this.state.selected);
  }

  /** Whether the search or a filter narrows the list. */
  get filtered(): boolean {
    return !!this.text.trim() || Object.keys(this.state.filters).length > 0;
  }

  /**
   * The families on a layer that the catalog has, in layer order: the
   * rows held on top of the list, whatever it is narrowed to.
   */
  get onLayers(): Family[] {
    const { catalog } = this.fonts;

    return this.layers.families.flatMap((id) => catalog.get(id) ?? []);
  }

  /** The words of some filters, joined; none of them set: nothing. */
  summarize(...ids: FilterId[]): string | undefined {
    const words = ids.flatMap((id) => this.described[id] ?? []);

    return words.join(" · ") || undefined;
  }

  /** The search, then every set filter: what narrows the list. */
  get narrowing(): Narrowing[] {
    const text = this.text.trim();
    const ids = Object.keys(this.described) as FilterId[];

    const search: Narrowing[] = text
      ? [{ id: SEARCH, label: `“${text}”` }]
      : [];

    return [
      ...search,
      ...ids.map((id) => ({ id, label: this.described[id] ?? "" })),
    ];
  }

  // --- Writes --------------------------------------------------------

  setText(text: string): void {
    this.text = text;
  }

  /** Set one filter; an empty value drops it. */
  setFilter<K extends FilterId>(id: K, value: Filters[K]): void {
    const filters = { ...this.state.filters };

    if (isEmpty(value)) delete filters[id];
    else filters[id] = value;

    this.state.filters = filters;
    this.save();
  }

  setSort(sort: Sort): void {
    this.state.sort = sort;
    this.save();
  }

  /** Drop the search and every filter. */
  /** Drop one thing that narrows the list; see {@link narrowing}. */
  dropNarrowing(id: Narrowing["id"]): void {
    if (id === SEARCH) this.setText("");
    else this.setFilter(id, undefined);
  }

  clearFilters(): void {
    this.text = "";
    this.state.filters = {};
    this.save();
  }

  setPreviewText(text: string): void {
    this.state.previewText = text;
    this.save();
    this.settle();
  }

  setPreviewSize(size: number): void {
    this.state.previewSize = clamp(size, PREVIEW_SIZE_LIMITS);
    this.save();
  }

  /** Set the preview weight, onto the nearest hundred in range. */
  setPreviewWeight(weight: number): void {
    const { step } = PREVIEW_WEIGHT_LIMITS;
    const hundred = Math.round(weight / step) * step;

    this.setPreviewStyle({
      ...this.state.previewStyle,
      weight: clamp(hundred, PREVIEW_WEIGHT_LIMITS),
    });
  }

  setPreviewItalic(italic: boolean): void {
    this.setPreviewStyle({ ...this.state.previewStyle, italic });
  }

  select(family: Family): void {
    this.state.selected = family.id;
    this.save();
  }

  /**
   * Move the selection by `rows` within the list, stopping at its
   * ends. With nothing of the list selected, the first row is.
   */
  step(rows: number): void {
    const families = this.results;
    if (families.length === 0) return;

    const index = families.findIndex(({ id }) => id === this.state.selected);
    const target = Math.min(families.length - 1, Math.max(0, index + rows));

    this.select(families[target]);
  }

  /**
   * Rate a family; 0 clears the rating. When that takes the selected
   * family out of the list, the selection moves to the row that took
   * its place, so a run of fonts can be rated without a key between.
   */
  rate(familyId: string, rating: Rating): void {
    const row = this.results.findIndex(({ id }) => id === familyId);

    this.fonts.userData.setRating(familyId, rating);

    if (row < 0 || familyId !== this.state.selected) return;

    const families = this.fonts.search(this.query);
    if (families.length === 0 || families.some(({ id }) => id === familyId)) {
      return;
    }

    this.select(families[Math.min(row, families.length - 1)]);
  }

  setSidebarWidth(width: number): void {
    this.state.sidebarWidth = clamp(width, SIDEBAR_LIMITS);
    this.save();
  }

  setDetailWidth(width: number): void {
    this.state.detailWidth = clamp(width, DETAIL_LIMITS);
    this.save();
  }

  setCollapsed(section: string, collapsed: boolean): void {
    this.state.collapsed[section] = collapsed;
    this.save();
  }

  /** Open state and toggle of the section saved under `id`. */
  section(id: string): { open: boolean; ontoggle: (open: boolean) => void } {
    return {
      open: !this.state.collapsed[id],
      ontoggle: (open) => this.setCollapsed(id, !open),
    };
  }

  // --- Lists ---------------------------------------------------------

  /** Delete a list; a filter that showed it is dropped. */
  deleteList(listId: string): void {
    if (this.state.filters.list === listId) this.setFilter("list", undefined);

    this.fonts.userData.deleteList(listId);
  }

  // --- Internals -----------------------------------------------------

  private setPreviewStyle(style: PreviewStyle): void {
    this.state.previewStyle = style;
    this.save();
    this.settle();
  }

  /** Hold the rows' fetches until the preview stops changing. */
  private settle(): void {
    this.settling = true;

    clearTimeout(this.pause);
    this.pause = setTimeout(() => (this.settling = false), PREVIEW_PAUSE_MS);
  }
}
