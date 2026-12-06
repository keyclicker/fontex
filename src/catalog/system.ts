/**
 * System fonts, through Chromium's Local Font Access API.
 *
 * The API hands out one entry per face, and one per named instance of
 * a variable font. Faces are grouped into families by name; axes come
 * from the font files.
 *
 * A static family renders under its real name: the OS already matches
 * its weights, italics and widths, collections included. A variable
 * family is registered from its files instead, because Chromium only
 * draws an installed font at its named instances and ignores
 * `font-variation-settings` on it.
 *
 * The desktop backend replaces this class later, behind the same
 * interface.
 */

import { type Axis, readAxes } from "../fonts/axes";
import { Emitter } from "./emitter";
import { addFace } from "./faces";
import { cssFamily, familyId, slugify } from "./names";
import { Once } from "./once";
import { knobAxes, parseStyleName, weightDescriptor } from "./style";
import type { Family, FontSource, LoadedFont, SourceStatus } from "./types";

export const SYSTEM_SOURCE_ID = "system";

/** One face, as `queryLocalFonts()` describes it. */
export interface LocalFont {
  family: string;

  /** Style name, e.g. `Bold Italic`. */
  style: string;

  /** The face's whole file. */
  blob(): Promise<Blob>;
}

/** The parts of the browser the source needs; tests fake them. */
export interface LocalFontsApi {
  /** Absent where the API doesn't exist. May prompt the user. */
  query?: () => Promise<LocalFont[]>;

  /** State of the `local-fonts` permission. */
  permission: () => Promise<PermissionState>;
}

/**
 * The real API. `queryLocalFonts` only exists in Chromium, and there
 * only in secure contexts.
 */
function browserApi(): LocalFontsApi {
  const scope = globalThis as { queryLocalFonts?: () => Promise<LocalFont[]> };

  return {
    query: scope.queryLocalFonts?.bind(scope),

    permission: async () => {
      const name = "local-fonts" as PermissionName;

      return (await navigator.permissions.query({ name })).state;
    },
  };
}

/** One font file, shared by every face cut from it. */
export interface LocalFile {
  blob: Blob;

  /** Every face in it is italic. */
  italic: boolean;

  /** Weights of its faces, as their style names spell them. */
  weights: number[];

  /** `undefined` when our reader can't read it (a collection). */
  axes?: Axis[];
}

/** How far a listing has got, in families. */
export interface ListingProgress {
  done: number;
  total: number;
}

/** A family record with the files behind it. */
export interface LocalFamily {
  family: Family;
  files: LocalFile[];
}

/**
 * Group faces into families, reading axes from their files.
 *
 * @param onprogress - Called after each family: reading the files is
 *   the slow part.
 * @returns Families in the order their first face appears.
 */
export async function groupLocalFonts(
  faces: LocalFont[],
  onprogress?: (progress: ListingProgress) => void,
): Promise<LocalFamily[]> {
  const byName = new Map<string, LocalFont[]>();

  for (const face of faces) {
    const group = byName.get(face.family) ?? [];

    group.push(face);
    byName.set(face.family, group);
  }

  const families: LocalFamily[] = [];

  for (const [name, group] of byName) {
    const files = await readFiles(group);
    const readable = files.flatMap((file) => (file.axes ? [file.axes] : []));

    /** Distinct weights of the upright or the italic files. */
    const weightsOf = (italic: boolean): number[] => {
      const matching = files.filter((file) => file.italic === italic);

      return [...new Set(matching.flatMap((file) => file.weights))].sort(
        (a, b) => a - b,
      );
    };

    families.push({
      files,
      family: {
        id: familyId(SYSTEM_SOURCE_ID, slugify(name)),
        source: SYSTEM_SOURCE_ID,
        name,
        axes: readable.length ? readable.reduce(mergeAxes, []) : undefined,
        weights: weightsOf(false),
        italics: weightsOf(true),
      },
    });

    onprogress?.({ done: families.length, total: byName.size });
  }

  return families;
}

/** Sort a family's faces into the files they come from. */
async function readFiles(faces: LocalFont[]): Promise<LocalFile[]> {
  const files = new Map<string, LocalFile>();

  for (const face of faces) {
    const blob = await face.blob();
    const key = await fileKey(blob);
    const style = parseStyleName(face.style);
    const known = files.get(key);

    // A named instance of a file we have: only its style is news
    if (known) {
      known.italic &&= style.italic;
      known.weights.push(style.weight);
      continue;
    }

    let axes: Axis[] | undefined;
    try {
      axes = await readAxes(await blob.arrayBuffer());
    } catch {
      // Unreadable by our reader; the family may still be static
    }

    files.set(key, {
      blob,
      italic: style.italic,
      weights: [style.weight],
      axes,
    });
  }

  return [...files.values()];
}

// Covers the table directory, checksums included, of any sane font
const FILE_KEY_BYTES = 512;

/**
 * Identify a font file without reading all of it. The API doesn't say
 * which faces share a file: same size and same table directory does.
 */
async function fileKey(blob: Blob): Promise<string> {
  const head = await blob.slice(0, FILE_KEY_BYTES).arrayBuffer();

  return `${blob.size}:${new Uint8Array(head).join()}`;
}

/** Union of two axis lists; a shared tag takes the wider range. */
function mergeAxes(into: Axis[], more: Axis[]): Axis[] {
  const merged = into.map((axis) => ({ ...axis }));

  for (const axis of more) {
    const known = merged.find((candidate) => candidate.tag === axis.tag);

    if (!known) {
      merged.push({ ...axis });
    } else {
      known.min = Math.min(known.min, axis.min);
      known.max = Math.max(known.max, axis.max);
    }
  }

  return merged;
}

/** Fonts installed on this computer. */
export class SystemSource implements FontSource {
  readonly id = SYSTEM_SOURCE_ID;
  readonly label = "System";

  /** Family id → its files, as of the last listing. */
  private readonly files = new Map<string, LocalFile[]>();
  private readonly loads = new Once<LoadedFont>();
  private readonly changes = new Emitter();

  /** Ids of the families a preview has drawn at least once. */
  private readonly drawn = new Set<string>();

  private reading: ListingProgress | undefined;
  private readonly progressed = new Emitter();

  constructor(private readonly api: LocalFontsApi = browserApi()) {}

  /**
   * How far the listing in flight has got. `undefined` between
   * listings, and until the browser has named the fonts.
   */
  get progress(): ListingProgress | undefined {
    return this.reading;
  }

  /**
   * Hear about every step of {@link SystemSource.progress}.
   *
   * @returns A function that removes the listener again.
   */
  watchProgress(listener: () => void): () => void {
    return this.progressed.subscribe(listener);
  }

  async status(): Promise<SourceStatus> {
    if (!this.api.query) return "unavailable";

    try {
      const state = await this.api.permission();

      if (state === "granted") return "ready";
      if (state === "denied") return "denied";
    } catch {
      // The permission has no name here: asking is the only way in
    }

    return "needs-permission";
  }

  /** Show the browser's permission prompt. Needs a click. */
  async connect(): Promise<SourceStatus> {
    try {
      await this.api.query?.();
    } catch {
      // Dismissed, blocked or no gesture: the status says which
    }

    const status = await this.status();
    if (status === "ready") this.changes.emit();

    return status;
  }

  async list(): Promise<Family[]> {
    if (!this.api.query || (await this.status()) !== "ready") return [];

    let families: LocalFamily[];
    try {
      families = await groupLocalFonts(await this.api.query(), (progress) =>
        this.report(progress),
      );
    } catch {
      return [];
    } finally {
      this.report(undefined);
    }

    this.files.clear();
    for (const { family, files } of families) this.files.set(family.id, files);

    return families.map(({ family }) => family);
  }

  load(family: Family): Promise<LoadedFont> {
    const loaded = (cssName: string): LoadedFont => ({
      id: family.id,
      label: family.name,
      family: cssName,
      axes: knobAxes(family),
    });

    // Static, or unreadable: the installed family does the job
    if (!family.axes?.length) return Promise.resolve(loaded(family.name));

    return this.loads.run(family.id, async () => {
      const name = cssFamily(family.id);

      // What our reader can't read, the browser can't register
      const files = (this.files.get(family.id) ?? []).filter(
        (file) => file.axes,
      );
      if (files.length === 0) throw new Error(`Not listed: ${family.id}`);

      await Promise.all(
        files.map(async ({ blob, italic, weights, axes = [] }) =>
          addFace(name, await blob.arrayBuffer(), {
            style: italic ? "italic" : "normal",
            weight: weightDescriptor(axes, weights[0]),
          }),
        ),
      );

      return loaded(name);
    });
  }

  /**
   * A row needs no axes: the installed family draws it, with nothing
   * to download. The browser still reads the file on first use, which
   * takes the main thread a moment: `fetch: false` keeps a family
   * that was never drawn in the fallback font.
   */
  preview(family: Family, _text?: string, fetch = true): string {
    if (fetch) this.drawn.add(family.id);

    return this.drawn.has(family.id) ? family.name : "";
  }

  subscribe(listener: () => void): () => void {
    return this.changes.subscribe(listener);
  }

  private report(progress: ListingProgress | undefined): void {
    this.reading = progress;
    this.progressed.emit();
  }
}
