/**
 * The font core: reads a font file into plain data. Names, metrics,
 * variation axes, OpenType features and character coverage, from TTF,
 * OTF, TTC, WOFF and WOFF2.
 *
 * The reader is the Rust crate in `core/`, compiled to WebAssembly by
 * `npm run build:core` into `./pkg/`. The types below are generated
 * from the crate, documentation included: change them there.
 *
 * Nothing is loaded until the first {@link readFont}: importing this
 * module costs a page nothing at startup.
 */

import type { FontErrorCode, FontInfo, ReadOutcome } from "./pkg/fontex_core";

export type {
  Axis,
  BoundingBox,
  Container,
  Coverage,
  Feature,
  FeatureDefault,
  FontErrorCode,
  FontInfo,
  Format,
  LayoutTable,
  LineMetrics,
  LineSource,
  Metrics,
  NamedInstance,
  Names,
  Outlines,
  Stroke,
} from "./pkg/fontex_core";

/** The compiled core: wasm-bindgen's glue around the module. */
type Core = typeof import("./pkg/fontex_core");

/** What {@link readFont} can be told. */
export interface ReadOptions {
  /**
   * Which face of a collection (`.ttc`) to read, from 0. A collection
   * says how many it has in `container.faceCount`.
   *
   * @defaultValue 0
   */
  face?: number;
}

/**
 * Raised when a file can't be read as a font.
 *
 * `code` says why:
 *
 * - `not-a-font`: not a TTF, OTF, TTC, WOFF or WOFF2 file at all.
 * - `malformed`: a font file, but damaged, cut short or inconsistent.
 * - `no-such-face`: {@link ReadOptions.face} is past the last face.
 * - `internal`: the core itself failed, which only a file too large
 *   for the memory at hand should cause.
 */
export class FontReadError extends Error {
  override name = "FontReadError";

  constructor(
    readonly code: FontErrorCode | "internal",
    message: string,
  ) {
    super(message);
  }
}

/**
 * Describe one face of a font file.
 *
 * The first call loads the core (a few milliseconds); later ones only
 * read. Reading runs on the calling thread: a web font takes about a
 * millisecond, a large CJK collection tens of them.
 *
 * @example
 * ```ts
 * const info = await readFont(await file.arrayBuffer());
 *
 * info.names.family; // "Inter"
 * info.axes.map((axis) => axis.tag); // ["opsz", "wght"]
 * info.features.filter((feature) => feature.default === "off");
 * ```
 *
 * @param bytes - The whole file: TTF, OTF, TTC, WOFF or WOFF2.
 * @returns The face, described. Tables the font could do without and
 *   that were unreadable are listed in `warnings`, not thrown.
 * @throws {FontReadError} If the file isn't a font, is damaged, or
 *   has no such face.
 */
export async function readFont(
  bytes: ArrayBuffer | Uint8Array,
  options: ReadOptions = {},
): Promise<FontInfo> {
  const core = await loadCore();
  const file = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);

  if (file.length > LARGE_FILE) shrinkAfterReads(core);

  let outcome: ReadOutcome;

  try {
    outcome = JSON.parse(core.readFont(file, options.face ?? 0));
  } catch (error) {
    // The core returns its errors; only a trap in it throws
    throw new FontReadError("internal", `The font reader failed: ${error}`);
  }

  if ("error" in outcome) {
    throw new FontReadError(outcome.error.code, outcome.error.message);
  }

  return outcome.ok;
}

/**
 * Describe every face of a font file: one, unless the file is a
 * collection.
 *
 * @param bytes - The whole file: TTF, OTF, TTC, WOFF or WOFF2.
 * @returns The faces, in file order.
 * @throws {FontReadError} If the file isn't a font or is damaged.
 */
export async function readFaces(
  bytes: ArrayBuffer | Uint8Array,
): Promise<FontInfo[]> {
  const faces = [await readFont(bytes)];
  const { faceCount } = faces[0].container;

  for (let face = 1; face < faceCount; face++) {
    faces.push(await readFont(bytes, { face }));
  }

  return faces;
}

/**
 * Load the core ahead of the first {@link readFont}, e.g. while the
 * user is still choosing a file. Safe to repeat: it loads once.
 */
export async function preloadCore(): Promise<void> {
  await loadCore();
}

// ---------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------

let core: Promise<Core> | undefined;

/** The core, instantiated on first use and shared from then on. */
function loadCore(): Promise<Core> {
  core ??= instantiate().catch((error: unknown) => {
    // A failed load is not kept: the next call tries again
    core = undefined;

    throw error;
  });

  return core;
}

/**
 * Fetch and instantiate the module.
 *
 * It is imported as base64 text, so a single-file build carries it
 * inside its one script; both imports are dynamic, so a build that
 * splits chunks fetches them only here.
 */
async function instantiate(): Promise<Core> {
  const [glue, wasm] = await Promise.all([
    import("./pkg/fontex_core.js"),
    import("./pkg/fontex_core_bg.wasm?inline"),
  ]);

  // Not by the glue's own async start: that one holds on to the first
  // instance for good, and to its memory; see `shrinkAfterReads`
  glue.initSync({
    module: await WebAssembly.compile(decodeDataUrl(wasm.default)),
  });

  return glue;
}

// ---------------------------------------------------------------------
// Memory
// ---------------------------------------------------------------------

// WebAssembly memory only grows, and a file is read in there whole. A
// file past this size leaves more behind than a new core costs
const LARGE_FILE = 1024 * 1024;

// Files are read in runs, as when the installed fonts are listed: the
// memory they share goes once a run is over
const SHRINK_DELAY_MS = 1000;

let shrinking: ReturnType<typeof setTimeout> | undefined;

/**
 * Start the core over with fresh memory, once no large file has been
 * read for a moment. Nothing is lost: it keeps no state.
 */
function shrinkAfterReads(core: Core): void {
  clearTimeout(shrinking);
  shrinking = setTimeout(() => core.__wbg_reset_state(), SHRINK_DELAY_MS);
}

// ---------------------------------------------------------------------
// Encoding
// ---------------------------------------------------------------------

/** The bytes of a base64 `data:` URL. */
function decodeDataUrl(url: string): Uint8Array<ArrayBuffer> {
  const base64 = atob(url.slice(url.indexOf(",") + 1));
  const bytes = new Uint8Array(base64.length);

  for (let i = 0; i < base64.length; i++) bytes[i] = base64.charCodeAt(i);

  return bytes;
}
