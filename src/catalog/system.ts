/**
 * System fonts: through Chromium's Local Font Access API in a browser,
 * through the native backend in the desktop app (`native-fonts.ts`).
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
 * Of a collection (`.ttc`) Chromium registers the first face only. A
 * variable face further in stays as installed: static, at its named
 * instances.
 *
 * Learning a family's axes means reading its files, so a listing is
 * remembered between sessions: only families whose faces changed are
 * read again. The files of a variable family are read when it loads,
 * and let go with it. The native backend lists the axes itself, so
 * there a listing reads no file here.
 */

import { type FontInfo, readFaces } from "../core";
import { Emitter } from "./emitter";
import { addFace, removeFaces } from "./faces";
import { axisRanges, mergeInfo } from "./info";
import { FontMemory } from "./memory";
import { cssFamily, familyId, slugify } from "./names";
import { Once } from "./once";
import { type DocumentStorage, LocalDocumentStorage } from "./storage";
import { knobAxes, parseStyleName, weightDescriptor } from "./style";
import type {
  AxisRange,
  FaceInfo,
  FaceStyle,
  Family,
  FontSource,
  LoadedFont,
  PreviewFont,
  SourceStatus,
} from "./types";

export const SYSTEM_SOURCE_ID = "system";

/** Where the browser keeps the remembered listing. */
export const SYSTEM_LISTING_KEY = "fontex:system-fonts";

/** One face, as `queryLocalFonts()` describes it. */
export interface LocalFont {
  /** Unique among the installed faces, e.g. `DejaVuSans-Bold`. */
  postscriptName: string;
  family: string;

  /** Style name, e.g. `Bold Italic`. */
  style: string;

  /** The face's whole file. */
  blob(): Promise<Blob>;

  /** What the native backend read from the file; absent in a browser. */
  native?: NativeFace;
}

/** A face the native backend has read, so the page doesn't have to. */
export interface NativeFace {
  /** Tells its file from the others. */
  file: string;

  /** Index of the face in its file: above 0 only in a collection. */
  face: number;
  axes: AxisRange[];

  /** Describe the face in full. */
  info(): Promise<FontInfo>;
}

/** The parts of the platform the source needs; tests fake them. */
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

/**
 * One face of a font file, shared by every style the browser lists
 * from it: the named instances of a variable font are styles of one
 * face.
 */
export interface LocalFile {
  /**
   * A listed font that hands out the file. Not the file itself: a
   * blob keeps every byte of it in memory.
   */
  font: LocalFont;

  /** Index of the face in its file: above 0 only in a collection. */
  face: number;

  /** Every style of it is italic. */
  italic: boolean;

  /** Weights of its styles, as their names spell them. */
  weights: number[];

  /** `undefined` when the file can't be read. */
  axes?: AxisRange[];
}

/** What the faces of one font file say. */
interface ReadFile {
  /** Tells the file from another. */
  key: string;

  /** Every face in it; `undefined` when the file can't be read. */
  faces?: FontInfo[];
}

/**
 * Reads font files, each once. The faces of a collection belong to
 * several families, so a listing meets the file once per family.
 */
export class LocalFiles {
  private readonly byKey = new Map<string, ReadFile>();

  /** PostScript name of a face or a named instance → its file. */
  private readonly byName = new Map<string, ReadFile>();

  /** What the file of a listed font says. */
  async read(font: LocalFont): Promise<ReadFile> {
    // Known by name, the file isn't asked for: the browser would copy
    // it whole, for each of its styles
    const named = this.byName.get(font.postscriptName);
    if (named) return named;

    const blob = await font.blob();
    const key = await fileKey(blob);

    const known = this.byKey.get(key);
    if (known) return known;

    const faces = await blob
      .arrayBuffer()
      .then(readFaces)
      .catch(() => undefined);

    const file = { key, faces };
    this.byKey.set(key, file);

    for (const name of faces?.flatMap(postscriptNames) ?? []) {
      this.byName.set(name, file);
    }

    return file;
  }
}

/** The names a face goes by: its own, and its named instances'. */
function postscriptNames({ names, instances }: FontInfo): string[] {
  return [
    names.postscriptName,
    ...instances.map((instance) => instance.postscriptName),
  ].filter((name) => name !== null);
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

/** A family record, and the faces it was learned from. */
export interface ListedFamily {
  family: Family;

  /**
   * Names its faces; see {@link facesKey}. A listing whose key differs
   * reads the family's files again.
   */
  faces: string;
}

/** The remembered listing, as stored. */
interface ListingDocument {
  version: typeof LISTING_VERSION;
  families: ListedFamily[];
}

const LISTING_VERSION = 2;

/** Sort faces by family name, in the order the names first appear. */
export function groupFaces(faces: LocalFont[]): Map<string, LocalFont[]> {
  const byName = new Map<string, LocalFont[]>();

  for (const face of faces) {
    const group = byName.get(face.family) ?? [];

    group.push(face);
    byName.set(face.family, group);
  }

  return byName;
}

/**
 * What tells a family's set of faces from another: their names. The
 * browser says nothing else about a face without reading its file, so
 * an added, removed or renamed face changes the key, and a file
 * swapped under the same names does not.
 */
export function facesKey(faces: LocalFont[]): string {
  return faces
    .map((face) => `${face.postscriptName}/${face.style}`)
    .sort()
    .join("\n");
}

/**
 * Build a family record from its faces, reading axes from their files.
 *
 * @param reader - Share one across the families of a listing.
 */
export async function readFamily(
  name: string,
  faces: LocalFont[],
  reader = new LocalFiles(),
): Promise<LocalFamily> {
  const files = await readFiles(faces, reader);
  const readable = files.some((file) => file.axes);

  /** Distinct weights of the upright or the italic files. */
  const weightsOf = (italic: boolean): number[] => {
    const matching = files.filter((file) => file.italic === italic);

    return [...new Set(matching.flatMap((file) => file.weights))].sort(
      (a, b) => a - b,
    );
  };

  return {
    files,
    family: {
      id: familyId(SYSTEM_SOURCE_ID, slugify(name)),
      source: SYSTEM_SOURCE_ID,
      name,
      axes: readable
        ? files.filter(registrable).reduce(mergeAxes, [])
        : undefined,
      weights: weightsOf(false),
      italics: weightsOf(true),
    },
  };
}

/**
 * Group faces into families. A family an earlier listing knows, with
 * the same faces, is taken from there; the files of the others are
 * read.
 *
 * @param known - Family name → what an earlier listing learned.
 * @param onprogress - Called after each family that had to be read:
 *   reading the files is the slow part.
 * @returns Families in the order their first face appears.
 */
export async function groupLocalFonts(
  faces: LocalFont[],
  known: ReadonlyMap<string, ListedFamily> = new Map(),
  onprogress?: (progress: ListingProgress) => void,
): Promise<ListedFamily[]> {
  const groups = [...groupFaces(faces)].map(([name, group]) => ({
    name,
    group,
    key: facesKey(group),
  }));

  const isKnown = ({ name, key }: (typeof groups)[number]): boolean =>
    known.get(name)?.faces === key;

  const total = groups.filter((group) => !isKnown(group)).length;
  let done = 0;

  const reader = new LocalFiles();

  const families: ListedFamily[] = [];

  for (const group of groups) {
    if (isKnown(group)) {
      families.push(known.get(group.name)!);
      continue;
    }

    const { family } = await readFamily(group.name, group.group, reader);

    families.push({ family, faces: group.key });
    onprogress?.({ done: ++done, total });
  }

  return families;
}

/** Sort a family's styles into the faces of the files they come from. */
async function readFiles(
  fonts: LocalFont[],
  reader: LocalFiles,
): Promise<LocalFile[]> {
  const files = new Map<string, LocalFile>();

  for (const font of fonts) {
    const style = parseStyleName(font.style);

    const { file, face, axes } = font.native ?? (await locate(font, reader));

    const key = `${file}#${face}`;
    const known = files.get(key);

    // A named instance of a face we have: only its style is news
    if (known) {
      known.italic &&= style.italic;
      known.weights.push(style.weight);
      continue;
    }

    // Unreadable, the family may still be static
    files.set(key, {
      font,
      face,
      italic: style.italic,
      weights: [style.weight],
      axes,
    });
  }

  return [...files.values()];
}

/**
 * Find a font's face by reading its file, where the platform doesn't
 * say.
 *
 * @returns No axes when the file can't be read.
 */
async function locate(
  font: LocalFont,
  reader: LocalFiles,
): Promise<Pick<NativeFace, "file"> & Pick<LocalFile, "face" | "axes">> {
  const { key, faces } = await reader.read(font);
  const face = faceIndex(faces ?? [], font);

  return {
    file: key,
    face,
    axes: faces && axisRanges(faces[face].axes),
  };
}

/**
 * Which face of its file a listed font is. The browser doesn't say;
 * the PostScript name does, of the face or of one of its named
 * instances, and failing that the family name.
 *
 * @param faces - Every face of the file.
 */
function faceIndex(faces: FontInfo[], font: LocalFont): number {
  if (faces.length < 2) return 0;

  const named = faces.findIndex((face) =>
    postscriptNames(face).includes(font.postscriptName),
  );
  if (named >= 0) return named;

  return Math.max(
    0,
    faces.findIndex(({ names }) => names.family === font.family),
  );
}

/**
 * Whether the page can register a face from its file: it has to be
 * readable, and the first of its file.
 */
function registrable(file: LocalFile): boolean {
  return !!file.axes && file.face === 0;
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

/** Add a file's axes to a list; a shared tag takes the wider range. */
function mergeAxes(into: AxisRange[], file: LocalFile): AxisRange[] {
  const merged = into.map((axis) => ({ ...axis }));

  for (const axis of file.axes ?? []) {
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

  private readonly loads = new Once<LoadedFont>();
  private readonly changes = new Emitter();

  /** Ids of the families a preview has drawn at least once. */
  private readonly drawn = new Set<string>();

  private reading: ListingProgress | undefined;
  private readonly progressed = new Emitter();

  /**
   * @param memory - The catalog's one {@link FontMemory}.
   * @param storage - Where the listing is remembered.
   */
  constructor(
    private readonly api: LocalFontsApi = browserApi(),
    private readonly memory: FontMemory = new FontMemory(),
    private readonly storage: DocumentStorage = new LocalDocumentStorage(
      SYSTEM_LISTING_KEY,
    ),
  ) {}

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

    const known = await this.remembered();

    let families: ListedFamily[];
    try {
      families = await groupLocalFonts(
        await this.api.query(),
        known,
        (progress) => this.report(progress),
      );
    } catch {
      return [];
    } finally {
      this.report(undefined);
    }

    const same =
      families.length === known.size &&
      families.every((listed) => known.get(listed.family.name) === listed);

    if (!same) await this.remember(families);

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

    this.memory.families.touch(family.id);

    return this.loads.run(family.id, async () => {
      const name = cssFamily(family.id);

      const faces = groupFaces((await this.api.query?.()) ?? []);
      const fresh = await readFamily(family.name, faces.get(family.name) ?? []);

      const files = fresh.files.filter(registrable);
      if (files.length === 0) throw new Error(`Not installed: ${family.name}`);

      let size = 0;

      const added = await Promise.all(
        files.map(async ({ font, italic, weights, axes = [] }) => {
          const blob = await font.blob();
          size += blob.size;

          return addFace(name, await blob.arrayBuffer(), {
            style: italic ? "italic" : "normal",
            weight: weightDescriptor(axes, weights[0]),
          });
        }),
      );

      this.memory.families.put(family.id, size, () => {
        removeFaces(added);
        this.loads.forget(family.id);
      });

      // A file swapped under the same names: list this family again
      if (!sameAxes(fresh.family.axes, family.axes)) {
        void this.relist(family.name);
      }

      return loaded(name);
    });
  }

  /**
   * One file holds a face; which one, the style names say. Reading it
   * is local, so the face is always described whole.
   */
  async info(family: Family, style: FaceStyle): Promise<FaceInfo> {
    const listed = groupFaces((await this.api.query?.()) ?? []);

    const styled = (listed.get(family.name) ?? []).map((font) => ({
      font,
      ...parseStyleName(font.style),
    }));
    const slanted = styled.filter(({ italic }) => italic === style.italic);

    const match =
      slanted.find(({ weight }) => weight === (style.weight ?? weight)) ??
      styled[0];
    if (!match) throw new Error(`Not installed: ${family.name}`);

    const { native } = match.font;
    if (native) return mergeInfo([await native.info()]);

    const file = await match.font.blob();
    const faces = await readFaces(await file.arrayBuffer());

    return mergeInfo([faces[faceIndex(faces, match.font)]]);
  }

  /**
   * Forget the remembered listing: the next one reads every installed
   * font again.
   */
  async forget(): Promise<void> {
    await this.remember([]);
  }

  /**
   * A row needs no axes: the installed family draws it, with nothing
   * to download. The browser still reads the file on first use, which
   * takes the main thread a moment: `fetch: false` keeps a family
   * that was never drawn loading.
   */
  preview(family: Family, _text?: string, fetch = true): PreviewFont {
    if (fetch) this.drawn.add(family.id);

    return this.drawn.has(family.id)
      ? { family: family.name, state: "ready" }
      : { family: "", state: "loading" };
  }

  subscribe(listener: () => void): () => void {
    return this.changes.subscribe(listener);
  }

  private report(progress: ListingProgress | undefined): void {
    this.reading = progress;
    this.progressed.emit();
  }

  /**
   * What the last listing learned, by family name. Never fails: a
   * missing or damaged document is an empty one.
   */
  private async remembered(): Promise<Map<string, ListedFamily>> {
    try {
      const document = JSON.parse(
        (await this.storage.read()) ?? "null",
      ) as ListingDocument | null;

      if (document?.version !== LISTING_VERSION) return new Map();

      return new Map(
        document.families.map((listed) => [listed.family.name, listed]),
      );
    } catch {
      return new Map();
    }
  }

  private async remember(families: ListedFamily[]): Promise<void> {
    const document: ListingDocument = { version: LISTING_VERSION, families };

    try {
      await this.storage.write(JSON.stringify(document));
    } catch {
      // Storage is full or blocked: the next listing reads it all again
    }
  }

  /** Drop one family from the remembered listing, and list again. */
  private async relist(name: string): Promise<void> {
    const known = await this.remembered();
    known.delete(name);

    await this.remember([...known.values()]);
    this.changes.emit();
  }
}

function sameAxes(
  a: AxisRange[] | undefined,
  b: AxisRange[] | undefined,
): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
