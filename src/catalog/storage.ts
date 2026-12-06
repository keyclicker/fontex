/**
 * Document storage: where the catalog keeps a small document between
 * sessions. `localStorage` in the browser now, a file on disk in the
 * desktop app later.
 */

/** Where one document lives. */
export interface DocumentStorage {
  /** The stored document; `null` when there is none yet. */
  read(): Promise<string | null>;

  /** Replace the stored document. */
  write(document: string): Promise<void>;
}

/** Keeps a document in `localStorage`, under `key`. */
export class LocalDocumentStorage implements DocumentStorage {
  constructor(private readonly key: string) {}

  async read(): Promise<string | null> {
    return localStorage.getItem(this.key);
  }

  async write(document: string): Promise<void> {
    localStorage.setItem(this.key, document);
  }
}
