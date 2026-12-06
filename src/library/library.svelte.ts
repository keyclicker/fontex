/**
 * Library mode state: which part of the catalog is open, how it is
 * filtered and previewed, and the family under inspection.
 */

import type {
  Category,
  Family,
  Query,
  Rating,
  RatingRange,
} from "../catalog";
import type { Fonts } from "../fonts/fonts.svelte";
import { createSaver, loadSaved } from "../persist";

// ---------------------------------------------------------------------
// Model
// ---------------------------------------------------------------------

/** The part of the catalog the list shows. */
export type Scope =
  | { kind: "all" }
  | { kind: "source"; id: string }
  | { kind: "rating"; range: RatingRange }
  | { kind: "list"; id: string };

export type Sort = NonNullable<Query["sort"]>;

/** One way to narrow the list by rating. */
export interface RatingScope {
  /** What the sidebar calls it. */
  label: string;
  range: RatingRange;
}

/** The ways to narrow the list by rating, as the sidebar offers them. */
export const RATING_SCOPES: readonly RatingScope[] = [
  { label: "5 stars", range: { min: 5, max: 5 } },
  { label: "4 and up", range: { min: 4, max: 5 } },
  { label: "3 and up", range: { min: 3, max: 5 } },
  { label: "2 and down", range: { min: 1, max: 2 } },
  { label: "Unrated", range: { min: 0, max: 0 } },
];

/** Names of the design classes, as the UI spells them. */
export const CATEGORY_LABELS: Record<Category, string> = {
  sans: "Sans serif",
  serif: "Serif",
  mono: "Monospace",
  display: "Display",
  handwriting: "Handwriting",
};

/** Everything that survives a reload. */
export interface LibraryState {
  version: typeof STATE_VERSION;
  scope: Scope;
  /** `all`: no category filter. */
  category: Category | "all";
  /** Only families with a variation axis. */
  variableOnly: boolean;
  sort: Sort;
  /** What every row is set in; empty: the family's own name. */
  previewText: string;
  /** Row font size in CSS px. */
  previewSize: number;
  /** Id of the family in the detail pane; empty for none. */
  selected: string;
  sidebarWidth: number;
  detailWidth: number;
  /** Section id → whether it is collapsed. Missing: open. */
  collapsed: Record<string, boolean>;
}

const STATE_VERSION = 2;
const STORAGE_KEY = "fontex:library";

export const PREVIEW_SIZE_LIMITS = { min: 12, max: 96 } as const;

export const SIDEBAR_LIMITS = { min: 176, max: 360 } as const;
export const DETAIL_LIMITS = { min: 264, max: 560 } as const;

// How long typing must pause before rows fetch a new preview text
const PREVIEW_PAUSE_MS = 350;

function defaultState(): LibraryState {
  return {
    version: STATE_VERSION,
    scope: { kind: "all" },
    category: "all",
    variableOnly: false,
    sort: "name",
    previewText: "",
    previewSize: 28,
    selected: "",
    sidebarWidth: 208,
    detailWidth: 320,
    collapsed: {},
  };
}

function clamp(value: number, limits: { min: number; max: number }): number {
  return Math.min(limits.max, Math.max(limits.min, Math.round(value)));
}

/** The catalog query that lists a scope. */
function scopeQuery(scope: Scope): Query {
  switch (scope.kind) {
    case "all":
      return {};
    case "source":
      return { sources: [scope.id] };
    case "rating":
      return { rating: scope.range };
    case "list":
      return { list: scope.id };
  }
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

  /** The preview text is being typed: rows wait before fetching. */
  typing = $state(false);

  /** The families the list shows, in order. */
  readonly results: Family[] = $derived.by(() =>
    this.fonts.search(this.query),
  );

  /** Rows the list shows at once, for paging; the list keeps it. */
  page = 1;

  private readonly save = createSaver(STORAGE_KEY, () => this.state);
  private pause: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly fonts: Fonts) {}

  // --- Reads ---------------------------------------------------------

  /** What the list asks the catalog for. */
  private get query(): Query {
    const { scope, category, variableOnly, sort } = this.state;

    return {
      ...scopeQuery(scope),
      text: this.text,
      categories: category === "all" ? undefined : [category],
      variable: variableOnly || undefined,
      sort,
    };
  }

  /** The family in the detail pane, if the catalog still has it. */
  get selected(): Family | undefined {
    return this.fonts.catalog.get(this.state.selected);
  }

  /** Whether the search or a filter narrows the scope. */
  get filtered(): boolean {
    const { category, variableOnly } = this.state;

    return !!this.text.trim() || category !== "all" || variableOnly;
  }

  inScope(scope: Scope): boolean {
    return JSON.stringify(scope) === JSON.stringify(this.state.scope);
  }

  // --- Writes --------------------------------------------------------

  setScope(scope: Scope): void {
    this.state.scope = scope;
    this.save();
  }

  setText(text: string): void {
    this.text = text;
  }

  setCategory(category: LibraryState["category"]): void {
    this.state.category = category;
    this.save();
  }

  setVariableOnly(only: boolean): void {
    this.state.variableOnly = only;
    this.save();
  }

  setSort(sort: Sort): void {
    this.state.sort = sort;
    this.save();
  }

  /** Drop the search and the filters; the scope stays. */
  clearFilters(): void {
    this.text = "";
    this.state.category = "all";
    this.state.variableOnly = false;
    this.save();
  }

  setPreviewText(text: string): void {
    this.state.previewText = text;
    this.save();

    this.typing = true;

    clearTimeout(this.pause);
    this.pause = setTimeout(() => (this.typing = false), PREVIEW_PAUSE_MS);
  }

  setPreviewSize(size: number): void {
    this.state.previewSize = clamp(size, PREVIEW_SIZE_LIMITS);
    this.save();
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

  // --- Lists ---------------------------------------------------------

  /** Delete a list; a scope that showed it falls back to everything. */
  deleteList(listId: string): void {
    if (this.inScope({ kind: "list", id: listId })) {
      this.setScope({ kind: "all" });
    }

    this.fonts.userData.deleteList(listId);
  }
}
