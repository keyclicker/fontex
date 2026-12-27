/** The font cache's browser storage: an IndexedDB database. */

import type { CachedFamily, FontCacheStorage } from "./cache";

/** The database of the font files. */
const FONTS = "fontex-fonts";
const DATABASE_VERSION = 1;

// Records by family id; files by `[family id, URL]`
const FAMILIES = "families";
const FILES = "files";

/**
 * Keeps the font cache in IndexedDB. It works from a page opened as a
 * file and inside a webview, where a service worker's cache does not.
 *
 * Every method rejects where IndexedDB is missing or blocked.
 */
export class IdbFontCacheStorage implements FontCacheStorage {
  private database: Promise<IDBDatabase> | undefined;

  /**
   * @param name - Of the database: each cache has one of its own.
   */
  constructor(private readonly name = FONTS) {}

  async list(): Promise<CachedFamily[]> {
    const { stores } = await this.begin("readonly");

    return settled<CachedFamily[]>(stores[FAMILIES].getAll());
  }

  async write(
    family: CachedFamily,
    files: ReadonlyMap<string, ArrayBuffer> = new Map(),
  ): Promise<void> {
    const { stores, done } = await this.begin("readwrite");

    stores[FAMILIES].put(family);
    for (const [url, bytes] of files)
      stores[FILES].put(bytes, [family.id, url]);

    await done;
  }

  async read(id: string, url: string): Promise<ArrayBuffer | undefined> {
    const { stores } = await this.begin("readonly");

    return settled<ArrayBuffer | undefined>(stores[FILES].get([id, url]));
  }

  async remove(ids: readonly string[]): Promise<void> {
    const { stores, done } = await this.begin("readwrite");

    for (const id of ids) {
      stores[FAMILIES].delete(id);

      // Every key that starts with the id: an array sorts after any URL
      stores[FILES].delete(IDBKeyRange.bound([id], [id, []]));
    }

    await done;
  }

  /** Start a transaction over both stores. */
  private async begin(mode: IDBTransactionMode): Promise<{
    stores: Record<string, IDBObjectStore>;
    done: Promise<void>;
  }> {
    this.database ??= open(this.name);

    const transaction = (await this.database).transaction(
      [FAMILIES, FILES],
      mode,
    );

    const done = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
    });

    return {
      stores: {
        [FAMILIES]: transaction.objectStore(FAMILIES),
        [FILES]: transaction.objectStore(FILES),
      },
      done,
    };
  }
}

/** Open the database, creating its stores the first time. */
async function open(name: string): Promise<IDBDatabase> {
  const request = indexedDB.open(name, DATABASE_VERSION);

  request.onupgradeneeded = () => {
    request.result.createObjectStore(FAMILIES, { keyPath: "id" });
    request.result.createObjectStore(FILES);
  };

  return settled(request);
}

/** The result of a request, once it has one. */
function settled<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
