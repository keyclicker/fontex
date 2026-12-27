/**
 * The app's fonts: the catalog and the user's data, made reactive.
 *
 * Every mode reaches fonts through one {@link Fonts}. Reads made in a
 * component or a `$derived` rerun when the catalog or the user data
 * changes; writes go straight to the catalog layer underneath.
 */

import { createSubscriber } from "svelte/reactivity";

import {
  addMarks,
  type Ancestor,
  type CacheUsage,
  type Catalog,
  type DbNote,
  type DbText,
  type FaceInfo,
  type FaceQuery,
  type Facets,
  type FaceStyle,
  type Family,
  type FontClass,
  type FontList,
  type FontState,
  type ListingProgress,
  type LoadedFont,
  openCatalog,
  type OpenCatalog,
  pageState,
  type PreviewFont,
  type PreviewStyle,
  type Query,
  type SourceStatus,
  type Typeface,
  type UserData,
} from "../catalog";
import { createSaver, loadSaved } from "../persist";

// ---------------------------------------------------------------------
// Model
// ---------------------------------------------------------------------

/** A font source, as a list of sources shows it. */
export interface SourceState {
  id: string;
  label: string;
  status: SourceStatus;

  /** A listing is in flight: the count may be about to change. */
  listing: boolean;

  /** Families it lists right now. */
  count: number;

  /** Why its last listing failed; `undefined` if it didn't. */
  failure?: string;
}

/** What survives a reload, beside the user data. */
interface FontsState {
  version: typeof STATE_VERSION;

  /** URL fonts to fetch again on the next load. */
  urls: string[];

  /** Ids of the families used last, newest first. */
  recent: string[];
}

const STATE_VERSION = 1;
const STORAGE_KEY = "fontex:fonts";

const RECENT_LIMIT = 8;

// How long font information waits for a quiet moment at most
const IDLE_TIMEOUT_MS = 1000;

/**
 * The browser's first idle moment. Font information waits for it: the
 * font core takes a while to start, and no first paint should.
 */
const idle = new Promise<void>((done) => {
  if (!("requestIdleCallback" in globalThis)) return done();

  requestIdleCallback(() => done(), { timeout: IDLE_TIMEOUT_MS });
});

/** Why system fonts can't be listed, in plain words. */
export const SYSTEM_STATUS_TEXT: Record<SourceStatus, string> = {
  ready: "Fontex can read the fonts installed on this computer.",
  "needs-permission":
    "Fontex needs your permission to read the fonts installed on " +
    "this computer. They stay on it.",
  denied:
    "Access to local fonts is blocked for this page. Allow “Fonts” " +
    "in the browser's site settings, then reload.",
  unavailable:
    "This browser can't list installed fonts. It takes a Chromium " +
    "browser, on HTTPS or localhost.",
};

/** What an error says, for the user to pass on. */
function reason(error: unknown): string | undefined {
  if (error === undefined) return undefined;

  return error instanceof Error ? error.message : String(error);
}

// ---------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------

/**
 * The reactive face of the catalog.
 *
 * @example
 * const fonts = await Fonts.open();
 *
 * // In a component: reruns when fonts or ratings change
 * const best = $derived(fonts.search({ rating: { min: 5, max: 5 } }));
 *
 * fonts.userData.setRating(family.id, 5);
 */
export class Fonts {
  private readonly saved: FontsState = $state(
    loadSaved<FontsState>(STORAGE_KEY, STATE_VERSION) ?? {
      version: STATE_VERSION,
      urls: [],
      recent: [],
    },
  );

  private readonly save = createSaver(STORAGE_KEY, () => this.saved);

  private readonly statuses: Record<string, SourceStatus> = $state({});

  /** The font cache has said what it stores. */
  private cacheReady = $state(false);

  // Each ties its callers to one kind of change underneath
  private readonly watchCatalog: () => void;
  private readonly watchUserData: () => void;
  private readonly watchProgress: () => void;
  private readonly watchCache: () => void;
  private readonly watchFaces: () => void;

  /** Settles once the saved URL fonts are back, or have failed. */
  private readonly restored: Promise<void>;

  /** Every source in catalog order, with its state. */
  readonly sources: SourceState[] = $derived.by(() => {
    const catalog = this.catalog;

    return catalog.sources.map(({ id, label }) => ({
      id,
      label,
      status: this.statuses[id] ?? "ready",
      listing: catalog.listing(id),
      count: catalog.search({ sources: [id] }).length,
      failure: reason(catalog.failure(id)),
    }));
  });

  /**
   * Starts listing every source and fetching the saved URL fonts;
   * neither is waited for.
   */
  constructor(private readonly opened: OpenCatalog) {
    const { catalog, userData, system, cache, memory } = opened;

    this.watchCatalog = createSubscriber((update) => catalog.subscribe(update));
    this.watchUserData = createSubscriber((update) =>
      userData.subscribe(update),
    );
    this.watchProgress = createSubscriber((update) =>
      system.watchProgress(update),
    );
    this.watchCache = createSubscriber((update) => cache.subscribe(update));
    this.watchFaces = createSubscriber((update) => memory.subscribe(update));

    // A listing that ends may have changed what its source can do
    catalog.subscribe(() => void this.probe());

    void cache.ready.then(() => (this.cacheReady = true));

    this.restored = this.restoreUrls();
    void catalog.refresh();
  }

  /**
   * Build the standard catalog and wrap it, once the marks that stand
   * in for missing and loading characters are on the page.
   */
  static async open(): Promise<Fonts> {
    const [opened] = await Promise.all([openCatalog(), addMarks()]);

    return new Fonts(opened);
  }

  // --- Reads ---------------------------------------------------------

  /** The catalog. Reading through here reruns on its changes. */
  get catalog(): Catalog {
    this.watchCatalog();

    return this.opened.catalog;
  }

  /** The user data. Reading through here reruns on its changes. */
  get userData(): UserData {
    this.watchUserData();

    return this.opened.userData;
  }

  /** {@link Catalog.search}, rerun on rating and list changes too. */
  search(query: Query = {}): Family[] {
    this.watchUserData();

    return this.catalog.search(query);
  }

  /** {@link Catalog.facets}, rerun on rating and list changes too. */
  facets(query: Query = {}): Facets {
    this.watchUserData();

    return this.catalog.facets(query);
  }

  /**
   * The user's lists, as fresh copies: a rename or a new member shows
   * up as a changed list, which is what a keyed `{#each}` looks for.
   */
  get lists(): FontList[] {
    return this.userData.lists().map((list) => ({ ...list }));
  }

  /** The families used last, newest first. */
  get recent(): Family[] {
    const { catalog } = this;

    return this.saved.recent.flatMap((id) => catalog.get(id) ?? []);
  }

  /** State of one source; `undefined` for an unknown id. */
  source(id: string): SourceState | undefined {
    return this.sources.find((source) => source.id === id);
  }

  /** Name of the source a family comes from, e.g. `Google Fonts`. */
  sourceLabel(family: Family): string {
    return this.opened.catalog.source(family.source)?.label ?? family.source;
  }

  /** Every class a family may have, in the classification's order. */
  get classes(): readonly FontClass[] {
    return this.opened.catalog.db.classes;
  }

  /** The class of a family, once fontex-db settled on one. */
  classOf(family: Family): FontClass | undefined {
    return this.classes.find(({ id }) => id === family.class);
  }

  /** Name of the finer style within a family's class. */
  subStyleOf({ record }: Family): string | undefined {
    return record && this.opened.catalog.db.subStyleOf(record);
  }

  /** What fontex-db says of a family; see {@link FontDb.note}. */
  dbNote({ record }: Family): DbNote | undefined {
    return record ? this.opened.catalog.db.note(record) : undefined;
  }

  /** The family of a typeface a note names, if the catalog has it. */
  familyOf({ record }: Typeface): Family | undefined {
    return record ? this.catalog.ofRecord(record) : undefined;
  }

  /** What a family comes from; see {@link FontDb.tree}. */
  ancestors({ record }: Family): Ancestor[] {
    return record ? this.opened.catalog.db.tree(record) : [];
  }

  /**
   * The rest of a family's note; see {@link FontDb.read}. It is
   * fetched, once: ask when the family is opened.
   */
  async readDbNote({ name, record }: Family): Promise<DbText> {
    if (!record) throw new Error(`Not in fontex-db: ${name}`);

    return this.opened.catalog.db.read(record);
  }

  /** See {@link SystemSource.progress}. */
  get systemProgress(): ListingProgress | undefined {
    this.watchProgress();

    return this.opened.system.progress;
  }

  /**
   * See {@link Catalog.preview}, and the page's word on it: `ready`
   * once every face the text needs is loaded. Reruns as fonts come
   * onto the page.
   *
   * Nothing is fetched until the font cache has said what it stores:
   * a row would ask for a preview of a family that is stored whole.
   * The call reruns once it has.
   *
   * @param style - What the text is drawn in: a real style of the
   *   family, see {@link drawnStyle}.
   */
  preview(
    family: Family,
    text: string,
    fetch: boolean,
    style: PreviewStyle,
  ): PreviewFont {
    const { catalog } = this.opened;
    this.watchFaces();

    const font = catalog.preview(
      family,
      text,
      fetch && this.cacheReady,
      style,
    );
    if (font.state !== "ready") return font;

    const query = {
      family: font.family,
      weight: String(style.weight),
      style: style.italic ? "italic" : "normal",
    };

    return { ...font, state: this.textState(query, text) };
  }

  /**
   * Whether text set in a font on the page can be drawn now; see
   * {@link pageState}. Faces still to fetch are asked for, and the
   * call reruns once they are in.
   */
  textState(font: FaceQuery, text: string): FontState {
    this.watchFaces();

    return pageState(font, text, () => this.opened.memory.changed());
  }

  /**
   * What the font cache holds; see {@link FontCache.usage}. A rating
   * or a list moves a family between its two tallies.
   */
  get cacheUsage(): CacheUsage {
    this.watchCache();
    this.watchUserData();

    return this.opened.cache.usage();
  }

  // --- Writes --------------------------------------------------------

  /**
   * Say which families `owner` shows right now; see
   * {@link FontMemory.claim}. Fonts nobody claims are released once
   * they haven't been needed for a while.
   */
  claim(owner: object, ids: readonly string[]): void {
    this.opened.memory.claim(owner, ids);
  }

  /**
   * Make a family renderable; see {@link Catalog.load}. A URL font
   * saved by an earlier session is waited for first.
   *
   * Claim the family first: it stays loaded only while it is claimed.
   */
  async load(id: string): Promise<LoadedFont> {
    await this.restored;

    return this.opened.catalog.load(id);
  }

  /**
   * What a face's font files say; see {@link Catalog.info}. The first
   * call starts the font core, once the page has had time to paint.
   */
  async info(id: string, style: FaceStyle, whole = false): Promise<FaceInfo> {
    await Promise.all([this.restored, idle]);

    return this.opened.catalog.info(id, style, whole);
  }

  /** Put a family at the head of {@link Fonts.recent}. */
  touch(id: string): void {
    const others = this.saved.recent.filter((recent) => recent !== id);

    this.saved.recent = [id, ...others].slice(0, RECENT_LIMIT);
    this.save();
  }

  /** See {@link UserSource.addFile}. */
  addFile(file: File): Promise<Family> {
    return this.opened.user.addFile(file);
  }

  /** See {@link UserSource.addUrl}. The URL comes back after a reload. */
  async addUrl(url: string): Promise<Family> {
    const family = await this.opened.user.addUrl(url);

    if (!this.saved.urls.includes(url)) {
      this.saved.urls.push(url);
      this.save();
    }

    return family;
  }

  /**
   * Drop stored font files and the texts of fontex-db, and release
   * every font nothing shows. Ratings, lists and the user's own notes
   * are never touched.
   *
   * @param all - Also the files of kept families, and what is
   *   remembered about the system fonts. Otherwise only the rest.
   */
  async clearCache(all = false): Promise<void> {
    const { catalog, cache, memory, system } = this.opened;

    memory.release();
    await Promise.all([cache.clear(all), catalog.db.forget()]);

    if (all) await system.forget();
  }

  /**
   * Ask for the system fonts, or once more after a failure. Call it
   * from a click handler.
   */
  async connectSystem(): Promise<void> {
    await this.opened.system.connect();
    await this.probe();
  }

  // --- Internals -----------------------------------------------------

  /** Ask every source what it can do right now. */
  private async probe(): Promise<void> {
    for (const source of this.opened.catalog.sources) {
      this.statuses[source.id] = await source.status();
    }
  }

  /** Fetch the saved URL fonts again; forget the ones that fail. */
  private async restoreUrls(): Promise<void> {
    const urls = [...this.saved.urls];
    if (urls.length === 0) return;

    const results = await Promise.allSettled(
      urls.map((url) => this.opened.user.addUrl(url)),
    );

    this.saved.urls = urls.filter((_, i) => results[i].status === "fulfilled");
    this.save();
  }
}
