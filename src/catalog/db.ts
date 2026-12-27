/**
 * fontex-db: what is known about a family beyond its font files. Its
 * class, what it comes from, what is similar, and a written note.
 *
 * The app ships with a snapshot of it (`npm run sync:db`). The text of
 * a note is fetched when its family is opened, from the very commit
 * the snapshot was taken from, so the two always agree.
 */

import { parse } from "smol-toml";

import { FontCache } from "./cache";
import type {
  DbSnapshot,
  SnapshotLink,
  SnapshotOutside,
  SnapshotRecord,
} from "./db-snapshot";
import { slugify } from "./names";
import { Once } from "./once";

const JSDELIVR = "https://cdn.jsdelivr.net/gh/keyclicker/fontex-db";

/** How far up a family tree goes: past this it is history, not help. */
export const TREE_DEPTH = 4;

// ---------------------------------------------------------------------
// Model
// ---------------------------------------------------------------------

/** A class of the formal classification. */
export interface FontClass {
  id: string;
  name: string;

  /** The branch it belongs to: `serif`, `lineal`, or one of its own. */
  branch: string;
  definition: string;
}

/** A typeface as a note names it: a family's, or one outside. */
export interface Typeface {
  name: string;

  /** Its record; see {@link Family.record}. */
  record?: string;

  /** Year of its first release, for one outside the catalog. */
  year?: number;

  /** The year is an estimate. */
  circa?: boolean;
}

/** A typeface another one comes from. */
export interface Ancestor extends Typeface {
  /** `based-on`: the same design carried on. */
  relation: "based-on" | "inspired-by";

  /** The page that says so. */
  source: string;

  /** What it comes from itself. */
  from: Ancestor[];
}

/** The part of a note that is always at hand. */
export interface DbNote {
  /** The family in one line, without a full stop. */
  summary: string;

  /** Closest first. */
  similar: Typeface[];

  /** Who wrote it as it stands: a model's name, or a person's. */
  writer: string;

  /** ISO date of that. */
  written: string;
}

/** The part of a note that is fetched; see {@link FontDb.read}. */
export interface DbText {
  origin: string;
  look: string;
  use: string;
  avoid: string;

  /** What to say of each similar typeface, by its name. */
  similar: Map<string, Comparison>;
}

/** How a similar typeface compares: in words, or on a page. */
export interface Comparison {
  /** How it differs, without a full stop. */
  differs?: string;

  /** The page that calls the two alike. */
  source?: string;
}

/** The fields of a note's file the app reads. */
interface NoteFile {
  origin: string;
  look: string;
  use: string;
  avoid: string;
  similar: ({ name: string } & Comparison)[];
}

// ---------------------------------------------------------------------
// Database
// ---------------------------------------------------------------------

const RELATIONS: Record<SnapshotLink["r"], Ancestor["relation"]> = {
  b: "based-on",
  i: "inspired-by",
};

const EMPTY: DbSnapshot = {
  commit: "",
  classes: [],
  labels: [],
  outside: [],
  families: [],
};

/**
 * fontex-db, by record. Records are kept as the snapshot has them and
 * read when asked for: most are never looked at.
 *
 * @example
 * const db = await FontDb.open(new FontCache());
 * const id = db.find("Inter")!;
 *
 * db.classOf(id); // "neo-grotesque"
 * db.tree(id).map(({ name }) => name); // ["San Francisco", "Helvetica"]
 * (await db.read(id)).origin; // "Begun by Rasmus Andersson in …"
 */
export class FontDb {
  /** The classes that have families, in the classification's order. */
  readonly classes: readonly FontClass[];

  /** Record id → its row. */
  private readonly rows = new Map<string, SnapshotRecord & SnapshotOutside>();

  /** Slug of a name → id of the record with that name. */
  private readonly names = new Map<string, string>();

  private readonly texts = new Once<DbText>();

  /**
   * @param snapshot - Knows nothing by default.
   * @param files - Keeps the notes that were read; stores nothing by
   *   default.
   */
  constructor(
    private readonly snapshot: DbSnapshot = EMPTY,
    private readonly files: FontCache = new FontCache(),
  ) {
    this.classes = snapshot.classes;

    for (const row of [...snapshot.families, ...snapshot.outside]) {
      const slug = slugify(row.n);
      const id = row.i ?? slug;

      this.rows.set(id, row);
      this.names.set(slug, id);
    }
  }

  /** The database over the snapshot bundled with the app. */
  static async open(files: FontCache): Promise<FontDb> {
    const { default: json } = await import("./fontex-db.json?raw");

    return new FontDb(JSON.parse(json) as DbSnapshot, files);
  }

  /** The record of the typeface with this name, by id. */
  find(name: string): string | undefined {
    return this.names.get(slugify(name));
  }

  /** Id of a record's class, once the database settled on one. */
  classOf(id: string): string | undefined {
    return this.rows.get(id)?.c;
  }

  /** Name of the finer style within a record's class. */
  subStyleOf(id: string): string | undefined {
    const { c, s } = this.rows.get(id) ?? {};
    const { subs } = this.snapshot.classes.find((one) => one.id === c) ?? {};

    return s && subs?.[s];
  }

  /** The note on a record; `undefined` while nobody has written one. */
  note(id: string): DbNote | undefined {
    const { t: summary, w: label, k: similar } = this.rows.get(id) ?? {};
    if (summary === undefined || label === undefined) return undefined;

    const [writer, written] = this.snapshot.labels[label];

    return {
      summary,
      similar: (similar ?? []).map((one) =>
        typeof one === "string" ? this.typeface(one) : { name: one.n },
      ),
      writer,
      written,
    };
  }

  /**
   * What a typeface comes from, each with what that comes from in
   * turn, up to {@link TREE_DEPTH} steps. Empty when nothing is known.
   *
   * A typeface may be reached in several ways. What it comes from is
   * said once, where it stands closest to the root; a link back to a
   * typeface above it is dropped.
   */
  tree(id: string): Ancestor[] {
    const roots: Ancestor[] = [];
    const seen = new Set([id]);

    // Level by level, so the closest place comes first
    let level = [{ id, from: roots, above: [id] }];

    for (let depth = 0; depth < TREE_DEPTH; depth++) {
      const next: typeof level = [];

      for (const { id, from, above } of level) {
        for (const { i, r, u } of this.rows.get(id)?.f ?? []) {
          if (above.includes(i)) continue;

          const ancestor: Ancestor = {
            ...this.typeface(i),
            relation: RELATIONS[r],
            source: u,
            from: [],
          };
          from.push(ancestor);

          if (seen.has(i)) continue;

          seen.add(i);
          next.push({ id: i, from: ancestor.from, above: [...above, i] });
        }
      }

      level = next;
    }

    return roots;
  }

  /**
   * The text of a record's note: stored if it was read before, else
   * over the network.
   *
   * @throws If it can't be fetched.
   */
  read(id: string): Promise<DbText> {
    return this.texts.run(id, async () => {
      const url = `${JSDELIVR}@${this.snapshot.commit}/notes/${id}.toml`;

      // Kept under its URL: after a sync the old text is never asked for
      const [file] = await this.files.load(url, async () => [
        { url, descriptors: {}, eager: true },
      ]);

      return parseNote(new TextDecoder().decode(file.bytes));
    });
  }

  /** Drop the stored notes. */
  forget(): Promise<void> {
    return this.files.clear(true);
  }

  private typeface(id: string): Typeface {
    const { n, y, a } = this.rows.get(id) ?? { n: id };

    return { name: n, record: id, year: y, circa: a === 1 };
  }
}

/** Read a note's file: TOML, its paragraphs wrapped by hand. */
function parseNote(toml: string): DbText {
  const note = parse(toml) as unknown as NoteFile;

  /** Undo the wrapping: a line break within a paragraph is a space. */
  const unwrap = (text: string): string => text.replace(/\s+/g, " ").trim();

  return {
    origin: unwrap(note.origin),
    look: unwrap(note.look),
    use: unwrap(note.use),
    avoid: unwrap(note.avoid),

    similar: new Map(
      note.similar.map(({ name, differs, source }) => [
        name,
        { differs: differs && unwrap(differs), source },
      ]),
    ),
  };
}
