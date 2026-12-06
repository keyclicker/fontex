/**
 * The catalog: every source's families merged into one searchable
 * library.
 */

import { Emitter } from "./emitter";
import { searchKey } from "./names";
import type { Category, Family, FontSource, LoadedFont } from "./types";
import type { UserData, Verdict } from "./userdata";

/** What to show. Every field narrows the result; all are optional. */
export interface Query {
  /**
   * Words to find in the family name, in any order, ignoring case and
   * diacritics. Names that start with the text come first.
   */
  text?: string;

  /** Source ids to keep, e.g. `["google", "system"]`. */
  sources?: string[];
  categories?: Category[];

  /**
   * `true`: families with at least one variation axis. `false`:
   * static ones. Families whose axes are unknown match neither.
   */
  variable?: boolean;

  /** Only fonts the user gave this verdict. */
  verdict?: Verdict;

  /** Only fonts on the user list with this id. */
  list?: string;

  /** Also show families another one replaces; hidden by default. */
  includeReplaced?: boolean;

  /**
   * `name` (default): alphabetical. `popularity`: most used first,
   * then the families no source ranks, alphabetical.
   */
  sort?: "name" | "popularity";
}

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
 * Google's.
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

  /** Every family, sorted by search key. */
  private entries: Entry[] = [];
  private byId = new Map<string, Family>();

  private readonly changes = new Emitter();

  /**
   * @param sources - In priority order: of two families with the same
   *   name, the earlier source's is listed first.
   * @param userData - Needed for the `verdict` and `list` filters.
   */
  constructor(
    readonly sources: readonly FontSource[],
    private readonly userData?: UserData,
  ) {
    for (const source of sources) {
      source.subscribe?.(() => void this.refresh(source.id));
    }
  }

  /**
   * Hear about changes to the set of families. Verdicts and lists
   * change elsewhere: subscribe to the {@link UserData} too.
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

    await Promise.all(
      sources.map(async (source) => {
        try {
          this.listed.set(source.id, await source.list());
          this.failures.delete(source.id);
        } catch (error) {
          this.failures.set(source.id, error);
        }

        this.merge();
      }),
    );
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
   * Filter and sort the library. Cheap enough to run on every
   * keystroke: one pass over precomputed keys, about half a
   * millisecond for 2,000 families.
   */
  search(query: Query = {}): Family[] {
    const text = searchKey(query.text ?? "").trim();
    const words = text.split(/\s+/).filter(Boolean);

    const sources = query.sources && new Set(query.sources);
    const categories = query.categories && new Set(query.categories);
    const listed =
      query.list === undefined
        ? undefined
        : new Set(this.userData?.list(query.list)?.fonts);

    const matches: { family: Family; rank: number }[] = [];

    for (const { family, key } of this.entries) {
      if (family.replacedBy && !query.includeReplaced) continue;
      if (sources && !sources.has(family.source)) continue;
      if (listed && !listed.has(family.id)) continue;

      if (categories && !(family.category && categories.has(family.category))) {
        continue;
      }

      if (query.variable !== undefined) {
        if (!family.axes || family.axes.length > 0 !== query.variable) continue;
      }

      if (query.verdict !== undefined) {
        if (this.userData?.verdict(family.id) !== query.verdict) continue;
      }

      if (!words.every((word) => key.includes(word))) continue;

      matches.push({ family, rank: rank(key, text, words) });
    }

    // Entries are in name order already, and the sort is stable
    const byPopularity = query.sort === "popularity";

    return matches
      .sort(
        (a, b) =>
          a.rank - b.rank ||
          (byPopularity ? popularity(a.family) - popularity(b.family) : 0),
      )
      .map((match) => match.family);
  }

  /**
   * Make a family renderable.
   *
   * @throws If the id is unknown or its source can't load it.
   */
  async load(id: string): Promise<LoadedFont> {
    const family = this.get(id);
    const source = family && this.source(family.source);
    if (!source) throw new Error(`Unknown font: ${id}`);

    return source.load(family);
  }

  /**
   * CSS `font-family` to draw a list row in; see
   * {@link FontSource.preview}.
   */
  preview(family: Family, text?: string): string {
    return this.source(family.source)?.preview(family, text) ?? "";
  }

  /** Rebuild the merged view from what the sources listed. */
  private merge(): void {
    // Copies: `replacedBy` is ours to write, the records are not
    const families = this.sources
      .flatMap((source) => this.listed.get(source.id) ?? [])
      .map((family) => ({ ...family }));

    this.byId = new Map(families.map((family) => [family.id, family]));

    for (const family of families) {
      for (const id of family.replaces ?? []) {
        const replaced = this.byId.get(id);
        if (replaced) replaced.replacedBy = family.id;
      }
    }

    this.entries = families
      .map((family) => ({ family, key: searchKey(family.name) }))
      .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

    this.changes.emit();
  }
}

/** How well a name matches the text: lower sorts first. */
function rank(key: string, text: string, words: string[]): number {
  if (words.length === 0) return 0;
  if (key.startsWith(text)) return 0;

  // A word of the name starts with what was typed first
  if (key.includes(` ${words[0]}`)) return 1;

  return 2;
}

function popularity(family: Family): number {
  return family.popularity ?? Infinity;
}
