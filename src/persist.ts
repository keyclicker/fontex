/**
 * Versioned JSON documents in `localStorage`, one key per store.
 *
 * A document from another version is dropped, never migrated: bump the
 * version whenever a saved shape changes.
 */

/** What every saved document carries. */
export interface Versioned {
  version: number;
}

const SAVE_DELAY_MS = 300;

/**
 * Read a saved document.
 *
 * @param key - Storage key, e.g. `fontex:inspect`.
 * @param version - The version the caller understands.
 * @returns The document, or `null` when absent, unreadable or from
 *   another version.
 */
export function loadSaved<T extends Versioned>(
  key: string,
  version: T["version"],
): T | null {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null");

    return saved?.version === version ? (saved as T) : null;
  } catch {
    return null;
  }
}

/**
 * Make a debounced save: call the result after every change, and
 * `read()` is written once the changes pause.
 *
 * @param key - Storage key to write.
 * @param read - Returns the document to save.
 */
export function createSaver(key: string, read: () => Versioned): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;

  const save = (): void => {
    try {
      localStorage.setItem(key, JSON.stringify(read()));
    } catch {
      // Storage is full, blocked or missing: the session still works
    }
  };

  return () => {
    clearTimeout(timer);
    timer = setTimeout(save, SAVE_DELAY_MS);
  };
}
