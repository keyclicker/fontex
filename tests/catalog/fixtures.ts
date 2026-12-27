/**
 * Shared test fixtures: family records, a small fontex-db, font files
 * and their descriptions, a scriptable source, and fakes of the page's
 * font set and of the font cache's storage.
 */

import { readFileSync } from "node:fs";

import { vi } from "vitest";

import type {
  AxisRange,
  CachedFamily,
  FaceInfo,
  FaceStyle,
  Family,
  FontCacheStorage,
  FontSource,
  LoadedFont,
  PreviewFont,
} from "../../src/catalog";
import { knobAxes, mergeInfo } from "../../src/catalog";
import type {
  DbSnapshot,
  SnapshotRecord,
} from "../../src/catalog/db-snapshot";
import { familyId, slugify } from "../../src/catalog/names";
import type { Feature, FontInfo } from "../../src/core";

/**
 * A real web font: one script subset of Inter, e.g. `latin`, from
 * `@fontsource-variable/inter`. Tests alone use that package.
 */
export function interFile(subset: string): Uint8Array<ArrayBuffer> {
  const dir = "node_modules/@fontsource-variable/inter/files";

  return new Uint8Array(
    readFileSync(`${dir}/inter-${subset}-opsz-normal.woff2`),
  );
}

/** Build a family record; `source` and `name` make the id. */
export function family(
  source: string,
  name: string,
  more: Partial<Family> = {},
): Family {
  return {
    id: familyId(source, slugify(name)),
    source,
    name,
    axes: [],
    weights: [400],
    italics: [],
    ...more,
  };
}

/** A fontex-db of a few classes and these families. */
export function dbSnapshot(
  families: SnapshotRecord[],
  more: Partial<DbSnapshot> = {},
): DbSnapshot {
  /** A class whose definition nobody reads. */
  const one = (id: string, name: string, branch: string) => ({
    id,
    name,
    branch,
    definition: `${name}, defined`,
  });

  return {
    commit: "c0ffee",
    classes: [
      one("didone", "Didone", "serif"),
      {
        ...one("slab", "Slab serif", "serif"),
        subs: { typewriter: "Typewriter" },
      },
      one("neo-grotesque", "Neo-grotesque", "lineal"),
      one("humanist-sans", "Humanist sans", "lineal"),
      one("script", "Script", "script"),
    ],
    labels: [["Opus 5.6", "2026-12-27"]],
    outside: [],
    families,
    ...more,
  };
}

// ---------------------------------------------------------------------
// Font files
// ---------------------------------------------------------------------

/**
 * The smallest font file the core reads: a `head` table and, with
 * axes, an `fvar`.
 *
 * @param size - Pad the file to this many bytes.
 * @param checksum - Stands in for what tells two fonts apart.
 */
export function fontFile(
  axes: AxisRange[] = [],
  size = 0,
  checksum = 0,
): ArrayBuffer {
  const head = new DataView(new ArrayBuffer(54));

  head.setUint16(0, 1); // majorVersion
  head.setUint32(12, 0x5f0f3cf5); // magicNumber
  head.setUint16(18, 1000); // unitsPerEm

  const fvar = new DataView(new ArrayBuffer(16 + axes.length * 20));

  fvar.setUint16(0, 1); // majorVersion
  fvar.setUint16(4, 16); // axesArrayOffset
  fvar.setUint16(8, axes.length);
  fvar.setUint16(10, 20); // axisSize

  axes.forEach((axis, i) => {
    const record = 16 + i * 20;

    writeTag(fvar, record, axis.tag);
    fvar.setInt32(record + 4, axis.min * 0x10000);
    fvar.setInt32(record + 8, axis.default * 0x10000);
    fvar.setInt32(record + 12, axis.max * 0x10000);
  });

  // Tables in tag order, each on a four-byte boundary
  const tables: [tag: string, table: DataView][] = [
    ...(axes.length ? [["fvar", fvar] as [string, DataView]] : []),
    ["head", head],
  ];

  const start = 12 + tables.length * 16;
  const length = tables.reduce(
    (sum, [, table]) => sum + pad(table.byteLength),
    start,
  );
  const font = new DataView(new ArrayBuffer(Math.max(size, length)));

  font.setUint32(0, 0x00010000);
  font.setUint16(4, tables.length);

  let offset = start;

  tables.forEach(([tag, table], i) => {
    const record = 12 + i * 16;

    writeTag(font, record, tag);
    font.setUint32(record + 4, checksum);
    font.setUint32(record + 8, offset);
    font.setUint32(record + 12, table.byteLength);
    new Uint8Array(font.buffer).set(new Uint8Array(table.buffer), offset);

    offset += pad(table.byteLength);
  });

  return font.buffer;
}

function pad(length: number): number {
  return (length + 3) & ~3;
}

function writeTag(view: DataView, offset: number, tag: string): void {
  for (let i = 0; i < 4; i++) view.setUint8(offset + i, tag.charCodeAt(i));
}

/** A feature as the core describes one; `off` by default. */
export function feature(tag: string, more: Partial<Feature> = {}): Feature {
  return {
    tag,
    name: tag,
    description: "",
    default: "off",
    tables: ["GSUB"],
    namedByFont: false,
    ...more,
  };
}

/** What the core says of a font with nothing in it, plus `more`. */
export function fontInfo(more: Partial<FontInfo> = {}): FontInfo {
  return {
    container: {
      format: "ttf",
      outlines: "truetype",
      faceCount: 1,
      face: 0,
      tables: [],
    },
    names: {
      family: null,
      style: null,
      fullName: null,
      postscriptName: null,
      version: null,
      designer: null,
      designerUrl: null,
      manufacturer: null,
      manufacturerUrl: null,
      license: null,
      licenseUrl: null,
      description: null,
      copyright: null,
      trademark: null,
      sampleText: null,
    },
    metrics: {
      unitsPerEm: 1000,
      glyphCount: 0,
      line: null,
      lineSource: null,
      hhea: null,
      typo: null,
      win: null,
      useTypoMetrics: false,
      xHeight: null,
      capHeight: null,
      italicAngle: null,
      underline: null,
      strikeout: null,
      avgCharWidth: null,
      maxAdvanceWidth: null,
      weightClass: null,
      widthClass: null,
      fixedPitch: false,
      boundingBox: { xMin: 0, yMin: 0, xMax: 0, yMax: 0 },
    },
    axes: [],
    instances: [],
    features: [],
    coverage: { count: 0, ranges: [] },
    warnings: [],
    ...more,
  };
}

// ---------------------------------------------------------------------
// Sources
// ---------------------------------------------------------------------

/** A source that lists what it is told and counts its loads. */
export class FakeSource implements FontSource {
  readonly label = "Fake";
  loads = 0;

  /** Family id → what its files say; a font of nothing by default. */
  readonly infos = new Map<string, FontInfo>();

  /** Every face asked about, as `<family id> <italic> <weight>`. */
  readonly asked: string[] = [];

  /** Files a face keeps back until it is asked for whole. */
  unread = 0;

  private listener = (): void => {};

  constructor(
    readonly id: string,
    public families: Family[],
  ) {}

  async status(): Promise<"ready"> {
    return "ready";
  }

  async list(): Promise<Family[]> {
    return this.families;
  }

  async load(found: Family): Promise<LoadedFont> {
    this.loads++;

    return {
      id: found.id,
      label: found.name,
      family: `css-${found.id}`,
      axes: knobAxes(found),
    };
  }

  async info(
    found: Family,
    style: FaceStyle,
    whole: boolean,
  ): Promise<FaceInfo> {
    this.asked.push(`${found.id} ${style.italic} ${style.weight} ${whole}`);

    const info = this.infos.get(found.id) ?? fontInfo();

    return mergeInfo([info], whole ? 0 : this.unread);
  }

  preview(found: Family): PreviewFont {
    return { family: `preview-${found.id}`, state: "ready" };
  }

  subscribe(listener: () => void): () => void {
    this.listener = listener;

    return () => {};
  }

  /** Replace the listing and tell the catalog. */
  relist(families: Family[]): void {
    this.families = families;
    this.listener();
  }
}

// ---------------------------------------------------------------------
// The page's fonts
// ---------------------------------------------------------------------

/** Stands in for `FontFace`: loads when told to, never by itself. */
export class FakeFace {
  status = "unloaded";

  /** Resolves once the face is loaded, as on the real thing. */
  readonly loaded: Promise<FakeFace>;

  /** What the browser does when a text needs the face. */
  use: () => void = () => {};

  constructor(
    readonly family: string,
    readonly source: string | ArrayBuffer,
    readonly descriptors: FontFaceDescriptors = {},
  ) {
    this.loaded = new Promise((resolve) => {
      this.use = () => {
        this.status = "loaded";
        resolve(this);
      };
    });
  }

  async load(): Promise<FakeFace> {
    this.use();

    return this;
  }
}

/**
 * Stub `FontFace` and `document.fonts`. Undo it with
 * `vi.unstubAllGlobals()`.
 *
 * @returns The faces registered with the page, live.
 */
export function fakePage(): Set<FakeFace> {
  const faces = new Set<FakeFace>();

  vi.stubGlobal("FontFace", FakeFace);
  vi.stubGlobal("document", {
    fonts: {
      add: (face: FakeFace) => faces.add(face),
      delete: (face: FakeFace) => faces.delete(face),
    },
  });

  return faces;
}

// ---------------------------------------------------------------------
// Font cache storage
// ---------------------------------------------------------------------

/** In-memory font cache storage; survives the cache built over it. */
export class FakeCacheStorage implements FontCacheStorage {
  readonly families = new Map<string, CachedFamily>();

  /** `<family id> <URL>` → bytes. */
  readonly files = new Map<string, ArrayBuffer>();

  /** Fail every call, like a blocked or full storage. */
  broken = false;

  async list(): Promise<CachedFamily[]> {
    this.check();

    return [...this.families.values()].map((family) => structuredClone(family));
  }

  async write(
    family: CachedFamily,
    files: ReadonlyMap<string, ArrayBuffer> = new Map(),
  ): Promise<void> {
    this.check();

    this.families.set(family.id, structuredClone(family));
    for (const [url, bytes] of files)
      this.files.set(`${family.id} ${url}`, bytes);
  }

  async read(id: string, url: string): Promise<ArrayBuffer | undefined> {
    this.check();

    return this.files.get(`${id} ${url}`);
  }

  async remove(ids: readonly string[]): Promise<void> {
    this.check();

    for (const id of ids) {
      this.families.delete(id);

      for (const key of this.files.keys()) {
        if (key.startsWith(`${id} `)) this.files.delete(key);
      }
    }
  }

  private check(): void {
    if (this.broken) throw new Error("Storage is blocked");
  }
}
