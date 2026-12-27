/**
 * Font catalog: one library over every place fonts come from, plus
 * what the user thinks of them. No UI in here.
 *
 * @example
 * const { catalog, userData, system } = await openCatalog();
 * await catalog.refresh();
 *
 * // A list row, drawn in its own font, or holding its place
 * const [family] = catalog.search({ text: "inter" });
 * const { family: css, state } = catalog.preview(family);
 * row.style.fontFamily = fontStack(css, state);
 *
 * // The stage of Font, Compare and Characters
 * const font = await catalog.load(family.id);
 * restyle(layer, fontCss(font, { wght: 500, opsz: 20 }));
 *
 * // System fonts, from a click handler
 * button.onclick = () => void system.connect();
 *
 * userData.setRating(family.id, 4);
 *
 * // A view says what it shows; the rest may be released
 * memory.claim(view, [family.id]);
 *
 * // What the font files say: features, metrics, characters
 * const info = await catalog.info(family.id, faceStyle(family, {}));
 */

import { FontCache, type FontCacheStorage } from "./cache";
import { IdbFontCacheStorage } from "./cache-idb";
import { Catalog } from "./catalog";
import { FontDb } from "./db";
import { GoogleSource } from "./google";
import { FontMemory } from "./memory";
import { nativeApi } from "./native-fonts";
import { RegistrySource } from "./registry";
import { type DocumentStorage, LocalDocumentStorage } from "./storage";
import { SYSTEM_LISTING_KEY, SystemSource } from "./system";
import { UserSource } from "./user";
import { USER_DATA_KEY, UserData } from "./userdata";
import { WebFonts } from "./webfonts";

export {
  CACHE_BUDGET,
  type CachedFamily,
  type CacheTally,
  type CacheUsage,
  FontCache,
  type FontCacheStorage,
} from "./cache";
export { IdbFontCacheStorage } from "./cache-idb";
export {
  type Facets,
  FILTER_IDS,
  type FilterId,
  type Filters,
  scriptsOf,
  UNCLASSED,
  UNKNOWN,
  type WeightNeed,
  weightRange,
} from "./filters";
export {
  drawnStyle,
  faceKey,
  faceStyle,
  matchWeight,
  mergeCoverage,
  mergeFeatures,
  mergeInfo,
} from "./info";
export { Catalog, type Query } from "./catalog";
export {
  type Ancestor,
  type Comparison,
  type DbFacts,
  type DbNote,
  type DbText,
  type FontClass,
  FontDb,
  TREE_DEPTH,
  type Typeface,
} from "./db";
export { GoogleSource } from "./google";
export {
  addMarks,
  type FaceQuery,
  fontStack,
  type FontState,
  pageState,
} from "./marks";
export { FontMemory, MEMORY_BUDGET, type MemoryBudget } from "./memory";
export { RegistrySource } from "./registry";
export { REGISTRY, type RegistryEntry } from "./registry-fonts";
export { type DocumentStorage, LocalDocumentStorage } from "./storage";
export {
  featureSettings,
  fontCss,
  knobAxes,
  REGULAR,
  snapToAxis,
  styleName,
} from "./style";
export { type ListingProgress, SystemSource } from "./system";
export {
  type AxisRange,
  CATEGORIES,
  type Category,
  type FaceInfo,
  type FaceStyle,
  type Family,
  type FontAxis,
  type FontSource,
  type LoadedFont,
  type PreviewFont,
  type PreviewStyle,
  type SourceStatus,
} from "./types";
export { UserSource } from "./user";
export {
  type FontList,
  HIGH_RATING,
  isHighRating,
  isLowRating,
  type Rating,
  type RatingRange,
  RATINGS,
  UserData,
} from "./userdata";
export { WebFonts } from "./webfonts";

/** The catalog with its standard sources, and the handles a UI needs. */
export interface OpenCatalog {
  catalog: Catalog;
  userData: UserData;

  /** For its permission flow: `status()` and `connect()`. */
  system: SystemSource;

  /** For `addFile()` and `addUrl()`. */
  user: UserSource;

  /** For `usage()` and `clear()`; not `ready` yet. */
  cache: FontCache;

  /** For `claim()`: what a view shows is never released. */
  memory: FontMemory;
}

/** Where the catalog keeps things between sessions. */
export interface CatalogStorage {
  /** Ratings, notes and lists. */
  userData: DocumentStorage;

  /** What the last system listing learned. */
  systemListing: DocumentStorage;

  /** Font files. */
  fonts: FontCacheStorage;

  /** The notes of fontex-db that were read. */
  notes: FontCacheStorage;
}

// Room for thousands of notes, a couple of kilobytes each
const NOTES_BUDGET = 8 * 1024 * 1024;

/** The browser's storage: `localStorage`, and IndexedDB for files. */
function browserStorage(): CatalogStorage {
  return {
    userData: new LocalDocumentStorage(USER_DATA_KEY),
    systemListing: new LocalDocumentStorage(SYSTEM_LISTING_KEY),
    fonts: new IdbFontCacheStorage(),
    notes: new IdbFontCacheStorage("fontex-notes"),
  };
}

/**
 * Build the standard catalog: registry, Google Fonts, system and
 * user fonts. Nothing is listed yet: call `catalog.refresh()`.
 *
 * @param storage - The browser's by default.
 */
export async function openCatalog(
  storage: CatalogStorage = browserStorage(),
): Promise<OpenCatalog> {
  const [userData, db] = await Promise.all([
    UserData.open(storage.userData),
    FontDb.open(new FontCache(storage.notes, { budget: NOTES_BUDGET })),
  ]);
  const memory = new FontMemory();

  // Not waited for: it opens its storage while the rest starts up
  const cache = new FontCache(storage.fonts, {
    kept: () => userData.kept(),
    held: (id) => memory.holds(id),
  });

  const web = new WebFonts(cache, memory);
  const system = new SystemSource(
    // A constant in a build, which leaves the native side off the web
    import.meta.env.MODE === "tauri" ? nativeApi() : undefined,
    memory,
    storage.systemListing,
  );
  const user = new UserSource();

  const catalog = new Catalog(
    [
      new RegistrySource(undefined, web),
      new GoogleSource(undefined, web),
      system,
      user,
    ],
    userData,
    db,
  );

  keepOffline(userData, catalog, cache);

  return { catalog, userData, system, user, cache, memory };
}

/**
 * Follow the user data: a family that was just rated high or put on a
 * list is loaded, which stores it, so it works offline from then on.
 * One that is no longer kept goes back under the cache's budget.
 */
function keepOffline(
  userData: UserData,
  catalog: Catalog,
  cache: FontCache,
): void {
  let kept = userData.kept();

  userData.subscribe(() => {
    const before = kept;
    kept = userData.kept();

    for (const id of kept) {
      if (before.has(id) || cache.has(id)) continue;

      catalog.load(id).catch(() => {
        // Offline, or gone: it is stored when it next loads
      });
    }

    void cache.trim();
  });
}
