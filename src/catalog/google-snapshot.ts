/**
 * The Google Fonts snapshot: the compact format of
 * `google-fonts.json` and its decoder.
 *
 * `scripts/sync-google.mjs` writes the file; nothing else should.
 */

import { familyId, slugify } from "./names";
import type { Category, Family } from "./types";

/** `google-fonts.json`, as stored. */
export interface GoogleSnapshot {
  /** ISO date of the sync. */
  synced: string;

  /** Subset names; families point into it by index. */
  subsets: string[];

  /** Sorted by name. */
  families: SnapshotFamily[];
}

/** One family, with one-letter keys to keep 2,000 of them small. */
export interface SnapshotFamily {
  /** Name, as the CSS API takes it. */
  n: string;
  c: Category;

  /** Upright weights. */
  w: number[];

  /** Italic weights; `1` when they mirror `w`; absent when none. */
  i?: number[] | 1;

  /** Axes as `[tag, min, default, max]`; absent on a static family. */
  a?: [tag: string, min: number, def: number, max: number][];

  /** Designers. */
  d?: string[];

  /** Indices into {@link GoogleSnapshot.subsets}. */
  s?: number[];

  /** Popularity rank; lower is more used. */
  p?: number;

  /** SPDX licence id. */
  l?: string;
}

export const GOOGLE_SOURCE_ID = "google";

/** Expand a snapshot into family records. */
export function decodeSnapshot(snapshot: GoogleSnapshot): Family[] {
  return snapshot.families.map((row) => ({
    id: familyId(GOOGLE_SOURCE_ID, slugify(row.n)),
    source: GOOGLE_SOURCE_ID,
    name: row.n,
    category: row.c,

    axes: (row.a ?? []).map(([tag, min, def, max]) => ({
      tag,
      min,
      default: def,
      max,
    })),
    weights: row.w,
    italics: row.i === 1 ? [...row.w] : (row.i ?? []),

    designers: row.d,
    license: row.l,
    subsets: row.s?.map((index) => snapshot.subsets[index]),
    popularity: row.p,
  }));
}
