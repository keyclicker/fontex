/**
 * User data: what the user thinks of each font. A rating, a note,
 * and named lists, all keyed by family id.
 *
 * Storage sits behind {@link DocumentStorage}: `localStorage` in the
 * browser now, a file on disk in the desktop app later.
 */

import { Emitter } from "./emitter";
import type { DocumentStorage } from "./storage";

/** The stars a font has, one to five; 0 while it isn't rated. */
export type Rating = 0 | 1 | 2 | 3 | 4 | 5;

/** Every rating a font can be given, lowest first. */
export const RATINGS = [1, 2, 3, 4, 5] as const satisfies readonly Rating[];

/**
 * The stars from which the user holds on to a font: see
 * {@link isHighRating} and {@link isLowRating}.
 */
export const HIGH_RATING: Rating = 3;

/** Whether a rating says the font is one to come back to. */
export function isHighRating(rating: Rating): boolean {
  return rating >= HIGH_RATING;
}

/** Whether a rating says the font is out of the running. */
export function isLowRating(rating: Rating): boolean {
  return rating > 0 && rating < HIGH_RATING;
}

/** The ratings a query lets through, both ends included. */
export interface RatingRange {
  min: Rating;
  max: Rating;
}

/** A named collection of fonts, e.g. "Body text candidates". */
export interface FontList {
  /** Stable: survives a rename. */
  id: string;
  name: string;

  /** Family ids, in the order they were added. */
  fonts: string[];
}

/**
 * The stored document. Bump `version` when the shape changes, and
 * teach {@link UserData.open} to read the old one.
 */
interface UserDataDocument {
  version: typeof DOCUMENT_VERSION;
  fonts: Record<string, { rating?: Rating; note?: string }>;
  lists: FontList[];
}

const DOCUMENT_VERSION = 2;

// The version that held a verdict in place of the rating, and what
// each verdict became
const VERDICT_VERSION = 1;
const VERDICT_RATINGS: Record<string, Rating> = { liked: 4, disliked: 1 };

/** Where the browser keeps the user data. */
export const USER_DATA_KEY = "fontex:userdata";

/**
 * The user's ratings, notes and lists.
 *
 * Reads are synchronous, from memory. Every change notifies
 * subscribers at once and is saved in the background.
 *
 * @example
 * const userData = await UserData.open(
 *   new LocalDocumentStorage(USER_DATA_KEY),
 * );
 * userData.setRating("google:inter", 4);
 * userData.addToList(userData.createList("Body text").id, "google:inter");
 */
export class UserData {
  private readonly ratings = new Map<string, Rating>();
  private readonly notes = new Map<string, string>();
  private readonly fontLists: FontList[] = [];

  private readonly changes = new Emitter();
  private saving: Promise<void> = Promise.resolve();
  private dirty = false;

  private constructor(private readonly storage: DocumentStorage) {}

  /**
   * Read the stored document. Never fails: a missing, unreadable or
   * damaged document yields what could be salvaged, down to nothing.
   * One from an older version is rewritten in today's shape.
   */
  static async open(storage: DocumentStorage): Promise<UserData> {
    const userData = new UserData(storage);

    try {
      const document: unknown = JSON.parse((await storage.read()) ?? "null");

      if (isRecord(document)) {
        userData.adopt(document);

        if (isOlder(document.version)) userData.save();
      }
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

  // --- Ratings and notes ---------------------------------------------

  rating(fontId: string): Rating {
    return this.ratings.get(fontId) ?? 0;
  }

  /** Set the rating; 0 clears it. */
  setRating(fontId: string, rating: Rating): void {
    if (rating) this.ratings.set(fontId, rating);
    else this.ratings.delete(fontId);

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

  /** Delete a list; its fonts keep their ratings and notes. */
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

  // --- Kept fonts ----------------------------------------------------

  /**
   * Ids of the fonts the user holds on to: those with a high rating,
   * and those on a list. The font cache never evicts them.
   */
  kept(): Set<string> {
    const kept = new Set(this.fontLists.flatMap((list) => list.fonts));

    for (const [fontId, rating] of this.ratings) {
      if (isHighRating(rating)) kept.add(fontId);
    }

    return kept;
  }

  // --- Internals -----------------------------------------------------

  /** Take whatever is well-formed out of a parsed document. */
  private adopt(document: Record<string, unknown>): void {
    const readRating =
      document.version === VERDICT_VERSION ? ratingOfVerdict : ratingOf;

    if (isRecord(document.fonts)) {
      for (const [fontId, entry] of Object.entries(document.fonts)) {
        if (!isRecord(entry)) continue;

        const rating = readRating(entry);
        const { note } = entry;

        if (rating) this.ratings.set(fontId, rating);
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

    for (const [fontId, rating] of this.ratings) fonts[fontId] = { rating };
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

  /** Notify, and save. */
  private changed(): void {
    this.changes.emit();
    this.save();
  }

  /** Queue one save for all changes of this tick. */
  private save(): void {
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

/** Whether a document's version is one from before today's shape. */
function isOlder(version: unknown): boolean {
  return typeof version === "number" && version < DOCUMENT_VERSION;
}

/** The rating a stored font entry holds; 0 when it has none. */
function ratingOf(entry: Record<string, unknown>): Rating {
  return RATINGS.find((rating) => rating === entry.rating) ?? 0;
}

/** The rating an entry gets for the verdict it held; 0 without one. */
function ratingOfVerdict(entry: Record<string, unknown>): Rating {
  const { verdict } = entry;

  return typeof verdict === "string" && Object.hasOwn(VERDICT_RATINGS, verdict)
    ? VERDICT_RATINGS[verdict]
    : 0;
}

/** Short random id; `crypto.randomUUID` needs a secure context. */
function newId(): string {
  return Math.random().toString(36).slice(2, 10);
}
