/**
 * User data: what the user thinks of each font. A verdict, a note,
 * and named lists, all keyed by family id.
 *
 * Storage sits behind {@link UserDataStorage}: `localStorage` in the
 * browser now, a file on disk in the desktop app later.
 */

import { Emitter } from "./emitter";

/** The user's call on a font; no verdict means undecided. */
export type Verdict = "liked" | "disliked";

/** A named collection of fonts, e.g. "Body text candidates". */
export interface FontList {
  /** Stable: survives a rename. */
  id: string;
  name: string;

  /** Family ids, in the order they were added. */
  fonts: string[];
}

/** Where the user data document lives. */
export interface UserDataStorage {
  /** The stored document; `null` when there is none yet. */
  read(): Promise<string | null>;

  /** Replace the stored document. */
  write(document: string): Promise<void>;
}

/**
 * The stored document. Bump `version` when the shape changes, and
 * teach {@link UserData.open} to read the old one.
 */
interface UserDataDocument {
  version: typeof DOCUMENT_VERSION;
  fonts: Record<string, { verdict?: Verdict; note?: string }>;
  lists: FontList[];
}

const DOCUMENT_VERSION = 1;
const STORAGE_KEY = "fontex:userdata";

/** Keeps the document in `localStorage`. */
export class LocalUserDataStorage implements UserDataStorage {
  constructor(private readonly key = STORAGE_KEY) {}

  async read(): Promise<string | null> {
    return localStorage.getItem(this.key);
  }

  async write(document: string): Promise<void> {
    localStorage.setItem(this.key, document);
  }
}

/**
 * The user's verdicts, notes and lists.
 *
 * Reads are synchronous, from memory. Every change notifies
 * subscribers at once and is saved in the background.
 *
 * @example
 * const userData = await UserData.open(new LocalUserDataStorage());
 * userData.setVerdict("google:inter", "liked");
 * userData.addToList(userData.createList("Body text").id, "google:inter");
 */
export class UserData {
  private readonly verdicts = new Map<string, Verdict>();
  private readonly notes = new Map<string, string>();
  private readonly fontLists: FontList[] = [];

  private readonly changes = new Emitter();
  private saving: Promise<void> = Promise.resolve();
  private dirty = false;

  private constructor(private readonly storage: UserDataStorage) {}

  /**
   * Read the stored document. Never fails: a missing, unreadable or
   * damaged document yields what could be salvaged, down to nothing.
   */
  static async open(storage: UserDataStorage): Promise<UserData> {
    const userData = new UserData(storage);

    try {
      userData.adopt(JSON.parse((await storage.read()) ?? "null"));
    } catch {
      // Unreadable or not JSON: start empty
    }

    return userData;
  }

  /** @returns A function that removes the listener again. */
  subscribe(listener: () => void): () => void {
    return this.changes.subscribe(listener);
  }

  /** Resolve once every change so far is in storage. */
  saved(): Promise<void> {
    return this.saving;
  }

  // --- Verdicts and notes --------------------------------------------

  verdict(fontId: string): Verdict | undefined {
    return this.verdicts.get(fontId);
  }

  /** Set the verdict; `undefined` goes back to undecided. */
  setVerdict(fontId: string, verdict: Verdict | undefined): void {
    if (verdict) this.verdicts.set(fontId, verdict);
    else this.verdicts.delete(fontId);

    this.changed();
  }

  /** The font's note; empty when there is none. */
  note(fontId: string): string {
    return this.notes.get(fontId) ?? "";
  }

  /** Set the note; an empty one removes it. */
  setNote(fontId: string, note: string): void {
    if (note) this.notes.set(fontId, note);
    else this.notes.delete(fontId);

    this.changed();
  }

  // --- Lists ---------------------------------------------------------

  /** Every list, in creation order. Treat them as read-only. */
  lists(): readonly FontList[] {
    return this.fontLists;
  }

  list(listId: string): FontList | undefined {
    return this.fontLists.find((list) => list.id === listId);
  }

  /** The lists a font is on. */
  listsOf(fontId: string): FontList[] {
    return this.fontLists.filter((list) => list.fonts.includes(fontId));
  }

  inList(listId: string, fontId: string): boolean {
    return this.list(listId)?.fonts.includes(fontId) ?? false;
  }

  createList(name: string): FontList {
    let id = newId();
    while (this.list(id)) id = newId();

    const list: FontList = { id, name, fonts: [] };

    this.fontLists.push(list);
    this.changed();

    return list;
  }

  renameList(listId: string, name: string): void {
    const list = this.list(listId);
    if (!list) return;

    list.name = name;
    this.changed();
  }

  /** Delete a list; its fonts keep their verdicts and notes. */
  deleteList(listId: string): void {
    const index = this.fontLists.findIndex((list) => list.id === listId);
    if (index < 0) return;

    this.fontLists.splice(index, 1);
    this.changed();
  }

  addToList(listId: string, fontId: string): void {
    const list = this.list(listId);
    if (!list || list.fonts.includes(fontId)) return;

    list.fonts.push(fontId);
    this.changed();
  }

  removeFromList(listId: string, fontId: string): void {
    const list = this.list(listId);
    const index = list?.fonts.indexOf(fontId) ?? -1;
    if (!list || index < 0) return;

    list.fonts.splice(index, 1);
    this.changed();
  }

  // --- Internals -----------------------------------------------------

  /** Take whatever is well-formed out of a parsed document. */
  private adopt(document: unknown): void {
    if (!isRecord(document)) return;

    if (isRecord(document.fonts)) {
      for (const [fontId, entry] of Object.entries(document.fonts)) {
        if (!isRecord(entry)) continue;

        const { verdict, note } = entry;

        if (verdict === "liked" || verdict === "disliked") {
          this.verdicts.set(fontId, verdict);
        }
        if (typeof note === "string" && note) this.notes.set(fontId, note);
      }
    }

    if (Array.isArray(document.lists)) {
      for (const list of document.lists) {
        if (!isRecord(list)) continue;

        const { id, name, fonts } = list;
        if (typeof id !== "string" || typeof name !== "string") continue;
        if (this.list(id)) continue;

        const ids = Array.isArray(fonts) ? fonts : [];

        this.fontLists.push({
          id,
          name,
          fonts: [...new Set(ids.filter((font) => typeof font === "string"))],
        });
      }
    }
  }

  private serialize(): string {
    const fonts: UserDataDocument["fonts"] = {};

    for (const [fontId, verdict] of this.verdicts) fonts[fontId] = { verdict };
    for (const [fontId, note] of this.notes) {
      fonts[fontId] = { ...fonts[fontId], note };
    }

    const document: UserDataDocument = {
      version: DOCUMENT_VERSION,
      fonts,
      lists: this.fontLists,
    };

    return JSON.stringify(document);
  }

  /** Notify, and queue one save for all changes of this tick. */
  private changed(): void {
    this.changes.emit();

    if (this.dirty) return;
    this.dirty = true;

    this.saving = this.saving.then(async () => {
      this.dirty = false;

      try {
        await this.storage.write(this.serialize());
      } catch {
        // Storage is full or blocked: the session still works
      }
    });
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Short random id; `crypto.randomUUID` needs a secure context. */
function newId(): string {
  return Math.random().toString(36).slice(2, 10);
}
