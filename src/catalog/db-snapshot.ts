/**
 * The fontex-db snapshot: the compact format of `fontex-db.json`.
 * {@link FontDb} reads it.
 *
 * `scripts/sync-db.mjs` writes the file; nothing else should.
 */

/** `fontex-db.json`, as stored. */
export interface DbSnapshot {
  /** The fontex-db commit it was taken from. */
  commit: string;

  /** The classes that have families, in the classification's order. */
  classes: SnapshotClass[];

  /** Who wrote notes, and when; a family points into it by index. */
  labels: SnapshotLabel[];

  /** Typefaces outside the catalog that family trees pass through. */
  outside: SnapshotOutside[];

  /** Every family of the database. */
  families: SnapshotRecord[];
}

/** One class of the formal classification. */
export interface SnapshotClass {
  id: string;
  name: string;

  /** The branch it belongs to: `serif`, `lineal`, or one of its own. */
  branch: string;
  definition: string;

  /** Its sub-styles: id → name. */
  subs?: Record<string, string>;
}

/** A note's writer, a model or a person, and an ISO date. */
export type SnapshotLabel = [by: string, date: string];

/** A typeface and what it comes from, with one-letter keys. */
export interface SnapshotTypeface {
  /** Name, as its makers write it. */
  n: string;

  /** Record id, where it isn't the slug of the name. */
  i?: string;

  /** What it comes from, the most direct first. */
  f?: SnapshotLink[];
}

/** One step up a family tree. */
export interface SnapshotLink {
  /** Id of the predecessor's record. */
  i: string;

  /** `b`: based on it. `i`: inspired by it. */
  r: "b" | "i";

  /** The page that says so. */
  u: string;
}

/** A typeface outside the catalog. */
export interface SnapshotOutside extends SnapshotTypeface {
  /** Year of its first release. */
  y?: number;

  /** `1` when the year is an estimate. */
  a?: 1;
}

/** One family; without a note it has no more than its facts. */
export interface SnapshotRecord extends SnapshotTypeface {
  /** Class id. */
  c?: string;

  /** Sub-style id. */
  s?: string;

  /** `1` when it is monospaced. */
  m?: 1;

  /** `1` when it draws symbols, not letters. */
  x?: 1;

  /** The note in one line. */
  t?: string;

  /** Index of the note's newest label. */
  w?: number;

  /** Similar typefaces, closest first: a record's id, or a bare name. */
  k?: (string | { n: string })[];
}
