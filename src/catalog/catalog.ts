/**
 * The catalog: every source's families merged into one searchable
 * library.
 */

import { FontDb } from "./db";
import { Emitter } from "./emitter";
import {
  type Facets,
  FILTER_IDS,
  type FilterId,
  type Filters,
  filterTests,
  type FilterTest,
} from "./filters";
import { faceKey } from "./info";
import { searchKey, sourceOf } from "./names";
import type {
  FaceInfo,
  FaceStyle,
  Family,
  FontSource,
  LoadedFont,
  PreviewFont,
  PreviewStyle,
} from "./types";
import type { Rating, UserData } from "./userdata";

/** What to show. Every field narrows the result; all are optional. */
export interface Query extends Filters {
  /**
   * Words to find in the family name, in any order, ignoring case and
   * diacritics. A name that is the text comes first, then the names
   * that start with it.
   */
  text?: string;

  /** Also show families another one replaces; hidden by default. */
  includeReplaced?: boolean;

  /**
   * `name` (default): alphabetical. `popularity`: most used first,
   * then the families no source ranks, alphabetical. `rating`: most
   * stars first, then the unrated; alphabetical among equals.
   */
  sort?: "name" | "popularity" | "rating";
}

// Face descriptions kept: a few fonts' worth, each tens of kilobytes
const INFO_LIMIT = 24;

/** A family with its precomputed search key. */
interface Entry {
  family: Family;
  key: string;
}

/**
 * One library over many sources.
 *
 * A family that names others in `replaces` supersedes them: they get
 * `replacedBy` and drop out of search results, though they stay
 * loadable by id. That is how the registry's Inter wins over
 * Google's; it takes Google's rank too, having none of its own.
 *
 * @example
 * const catalog = new Catalog([new GoogleSource()], userData);
 * await catalog.refresh();
 *
 * const mono = catalog.search({ text: "mono", variable: true });
 * const font = await catalog.load(mono[0].id);
 * restyle(el, fontCss(font, { wght: 500 }));
 */
export class Catalog {
  /** Source id → what it last listed. */
  private readonly listed = new Map<string, Family[]>();

  /** Source id → why its last listing failed. */
  private readonly failures = new Map<string, unknown>();

  /** Source id → its newest listing, while that one is in flight. */
  private readonly listings = new Map<string, Promise<void>>();

  /** Every family, sorted by search key. */
  private entries: Entry[] = [];
  private byId = new Map<string, Family>();

  /** fontex-db record → the family it is about. */
  private byRecord = new Map<string, Family>();

  /**
   * `<family id>|<face>|<whole>` → the face's description, for the
   * ones asked for last; the first key is the oldest.
   */
  private readonly infos = new Map<string, Promise<FaceInfo>>();

  private readonly changes = new Emitter();

  /**
   * @param sources - In priority order: of two families with the same
   *   name, the earlier source's is listed first.
   * @param userData - Needed for the `rating` and `list` filters, and
   *   to sort by rating.
   * @param db - Gives families their class; it knows none by default.
   */
  constructor(
    readonly sources: readonly FontSource[],
    private readonly userData?: UserData,
    readonly db: FontDb = new FontDb(),
  ) {
    for (const source of sources) {
      source.subscribe?.(() => {
        // Its fonts may be other files now
        this.forgetInfo(source.id);

        void this.refresh(source.id);
      });
    }
  }

  /**
   * Hear about changes to the set of families, and about a source
   * starting to list. Ratings and lists change elsewhere: subscribe
   * to the {@link UserData} too.
   */
  subscribe(listener: () => void): () => void {
    return this.changes.subscribe(listener);
  }

  source(id: string): FontSource | undefined {
    return this.sources.find((source) => source.id === id);
  }

  /**
   * List the sources again and merge the results. Each source lands
   * as soon as it answers, so a slow one doesn't hold the rest back.
   * A source that fails keeps its previous families; see
   * {@link Catalog.failure}.
   *
   * @param sourceId - Refresh only this source.
   */
  async refresh(sourceId?: string): Promise<void> {
    const sources = this.sources.filter(
      (source) => sourceId === undefined || source.id === sourceId,
    );

    await Promise.all(sources.map((source) => this.relist(source)));
  }

  /** Whether a source is listing right now: its families may change. */
  listing(sourceId: string): boolean {
    return this.listings.has(sourceId);
  }

  /** Why a source's last listing failed; `undefined` if it didn't. */
  failure(sourceId: string): unknown {
    return this.failures.get(sourceId);
  }

  /** Look a family up, replaced ones included. */
  get(id: string): Family | undefined {
    return this.byId.get(id);
  }

  /**
   * The family a fontex-db record is about. Of several with its name,
   * the one the first source lists.
   */
  ofRecord(record: string): Family | undefined {
    return this.byRecord.get(record);
  }

  /**
   * Filter and sort the library. Cheap enough to run on every
   * keystroke: one pass over precomputed keys, about half a
   * millisecond for 2,000 families.
   */
  search(query: Query = {}): Family[] {
    const words = searchWords(query.text);
    const tests = this.activeTests(query);

    const matches: { family: Family; rank: number }[] = [];

    for (const { family, key } of this.entries) {
      if (family.replacedBy && !query.includeReplaced) continue;
      if (!tests.every((test) => test.passes(family))) continue;
      if (!words.every((word) => key.includes(word))) continue;

      matches.push({ family, rank: rank(key, words) });
    }

    // Entries are in name order already, and the sort is stable
    const order = this.order(query.sort);

    return matches
      .sort((a, b) => a.rank - b.rank || order(a.family, b.family))
      .map((match) => match.family);
  }

  /**
   * Count, for every value of every filter, the families it would
   * show with the rest of the query as it is: what a sidebar shows
   * beside each choice. One pass, as cheap as a {@link search}.
   *
   * @example
   * const { total, counts } = catalog.facets({ sources: ["google"] });
   * counts.sources.get("system"); // system fonts, were they chosen
   * counts.scripts.get("cyrillic"); // Google fonts with Cyrillic
   */
  facets(query: Query = {}): Facets {
    const words = searchWords(query.text);
    const tests = this.tests(query);

    const counts = Object.fromEntries(
      FILTER_IDS.map((id) => [id, new Map<string, number>()]),
    ) as Facets["counts"];
    let total = 0;

    const count = (id: FilterId, family: Family): void => {
      const values = counts[id];

      for (const value of tests[id].values(family)) {
        values.set(value, (values.get(value) ?? 0) + 1);
      }
    };

    for (const { family, key } of this.entries) {
      if (family.replacedBy && !query.includeReplaced) continue;
      if (!words.every((word) => key.includes(word))) continue;

      const failed = FILTER_IDS.filter(
        (id) => tests[id].active && !tests[id].passes(family),
      );

      // Failing one filter, a family still counts for that one's values
      if (failed.length === 0) total++;
      if (failed.length <= 1) {
        for (const id of failed.length ? failed : FILTER_IDS) count(id, family);
      }
    }

    return { total, counts };
  }

  /**
   * Make a family renderable. Waits for its source to finish listing
   * first: a slow source may be about to name it.
   *
   * @throws If the id is unknown or its source can't load it.
   */
  async load(id: string): Promise<LoadedFont> {
    await this.listings.get(sourceOf(id));

    const family = this.get(id);
    const source = family && this.source(family.source);
    if (!source) throw new Error(`Unknown font: ${id}`);

    return source.load(family);
  }

  /**
   * Describe one face of a family from its font files: names,
   * metrics, axes, features and the characters it covers.
   *
   * The files at hand are read, which downloads nothing for a family
   * that is loaded. A web font keeps the scripts no text has needed
   * in files of their own: those are left out and counted in
   * `unread`, unless `whole` is set. The answer is remembered.
   *
   * @param style - Which face; see {@link faceStyle}.
   * @param whole - Also fetch the files that aren't at hand.
   * @throws If the id is unknown, or the files can't be had or read.
   *
   * @example
   * const font = await catalog.load(family.id);
   * const info = await catalog.info(family.id, faceStyle(family, {}));
   *
   * info.features.map((feature) => feature.tag); // ["calt", "case", …]
   */
  async info(id: string, style: FaceStyle, whole = false): Promise<FaceInfo> {
    // A whole description answers for a part of it too
    const known = this.infos.get(infoKey(id, style, true));
    if (known) return known;

    const partial = await this.describe(id, style, false);

    return whole && partial.unread > 0
      ? this.describe(id, style, true)
      : partial;
  }

  /** The font to draw a list row in; see {@link FontSource.preview}. */
  preview(
    family: Family,
    text?: string,
    fetch?: boolean,
    style?: PreviewStyle,
  ): PreviewFont {
    const source = this.source(family.source);

    return (
      source?.preview(family, text, fetch, style) ?? {
        family: "",
        state: "failed",
      }
    );
  }

  /** The test of every filter of a query. */
  private tests(filters: Filters): Record<FilterId, FilterTest> {
    // Family id → the lists it is on, built once per query
    const lists = new Map<string, string[]>();

    for (const { id, fonts } of this.userData?.lists() ?? []) {
      for (const font of fonts) {
        lists.set(font, [...(lists.get(font) ?? []), id]);
      }
    }

    return filterTests(filters, {
      rating: (family) => this.rating(family),
      lists: (family) => lists.get(family.id) ?? [],
    });
  }

  /** The tests of the filters a query sets. */
  private activeTests(filters: Filters): FilterTest[] {
    return Object.values(this.tests(filters)).filter((test) => test.active);
  }

  /** The user's rating of a family; 0 without user data. */
  private rating(family: Family): Rating {
    return this.userData?.rating(family.id) ?? 0;
  }

  /** How a sort compares two families the text ranks alike. */
  private order(sort: Query["sort"]): (a: Family, b: Family) => number {
    switch (sort) {
      case "popularity":
        return (a, b) => popularity(a) - popularity(b);
      case "rating":
        return (a, b) => this.rating(b) - this.rating(a);
      default:
        return () => 0;
    }
  }

  /** Ask a source for a face's description, once. */
  private describe(
    id: string,
    style: FaceStyle,
    whole: boolean,
  ): Promise<FaceInfo> {
    const key = infoKey(id, style, whole);
    const known = this.infos.get(key);

    const info = known ?? this.read(id, style, whole);

    // Back in as the newest; a failed read is asked again next time
    this.infos.delete(key);
    this.infos.set(key, info);

    if (!known) {
      info.catch(() => {
        if (this.infos.get(key) === info) this.infos.delete(key);
      });
    }

    if (this.infos.size > INFO_LIMIT) {
      this.infos.delete(this.infos.keys().next().value!);
    }

    return info;
  }

  private async read(
    id: string,
    style: FaceStyle,
    whole: boolean,
  ): Promise<FaceInfo> {
    await this.listings.get(sourceOf(id));

    const family = this.get(id);
    const source = family && this.source(family.source);
    if (!source) throw new Error(`Unknown font: ${id}`);

    return source.info(family, style, whole);
  }

  /** Drop the remembered descriptions of a source's families. */
  private forgetInfo(sourceId: string): void {
    for (const key of [...this.infos.keys()]) {
      if (sourceOf(key) === sourceId) this.infos.delete(key);
    }
  }

  /** List one source and merge what it answers. */
  private relist(source: FontSource): Promise<void> {
    const listing = this.ask(source).then(() => {
      // A newer listing of the same source may still be running
      if (this.listings.get(source.id) === listing) {
        this.listings.delete(source.id);
      }

      this.merge();
    });

    this.listings.set(source.id, listing);
    this.changes.emit();

    return listing;
  }

  /** Take a source's listing, or note why it failed. Never throws. */
  private async ask(source: FontSource): Promise<void> {
    try {
      this.listed.set(source.id, await source.list());
      this.failures.delete(source.id);
    } catch (error) {
      this.failures.set(source.id, error);
    }
  }

  /** Rebuild the merged view from what the sources listed. */
  private merge(): void {
    // Copies: what the catalog sets is ours to write, the records are not
    const families: Family[] = this.sources
      .flatMap((source) => this.listed.get(source.id) ?? [])
      .map((family) => ({ ...family, record: this.db.find(family.name) }));

    this.byId = new Map(families.map((family) => [family.id, family]));

    for (const family of families) {
      for (const id of family.replaces ?? []) {
        const replaced = this.byId.get(id);
        if (!replaced) continue;

        replaced.replacedBy = family.id;

        // Unranked by its own source, it stands where that one stood
        family.popularity ??= replaced.popularity;
        family.record ??= replaced.record;
      }
    }

    this.applyFacts(families);

    this.entries = families
      .map((family) => ({ family, key: searchKey(family.name) }))
      .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

    this.changes.emit();
  }

  /** Give every family with a record its facts, and index the records. */
  private applyFacts(families: readonly Family[]): void {
    this.byRecord = new Map();

    for (const family of families) {
      const { record, replacedBy } = family;
      if (record === undefined) continue;

      Object.assign(family, this.db.facts(record));

      if (!replacedBy && !this.byRecord.has(record)) {
        this.byRecord.set(record, family);
      }
    }
  }
}

function infoKey(id: string, style: FaceStyle, whole: boolean): string {
  return `${id}|${faceKey(style)}|${whole}`;
}

/** The words of a search, folded like the keys they are found in. */
function searchWords(text = ""): string[] {
  return searchKey(text).trim().split(/\s+/).filter(Boolean);
}

/** How well a name matches the words: lower sorts first. */
function rank(key: string, words: string[]): number {
  const text = words.join(" ");

  if (words.length === 0 || key === text) return 0;
  if (key.startsWith(text)) return 1;

  // A word of the name starts with what was typed first
  if (key.includes(` ${words[0]}`)) return 2;

  return 3;
}

function popularity(family: Family): number {
  return family.popularity ?? Infinity;
}
