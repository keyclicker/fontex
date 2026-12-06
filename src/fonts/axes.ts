/**
 * Variation axis reader: finds the `fvar` table in a font file and
 * decodes its axis records.
 *
 * Understands bare sfnt (TTF/OTF), WOFF and WOFF2 containers. WOFF2
 * needs a Brotli-capable `DecompressionStream`.
 */

/** One variation axis, as declared in the font's `fvar` table. */
export interface Axis {
  /** Four-character OpenType tag, e.g. `wght`. */
  tag: string;
  min: number;
  default: number;
  max: number;
}

/** Raised when a file can't be read as a font. */
export class FontFormatError extends Error {
  override name = "FontFormatError";
}

/**
 * Read the variation axes of a font file.
 *
 * @param bytes - Whole font file: TTF, OTF, WOFF or WOFF2.
 * @returns Axes in `fvar` order; empty for a static font.
 * @throws {FontFormatError} If the file isn't a supported font, is
 *   damaged, or needs a decompressor this runtime lacks.
 */
export async function readAxes(bytes: ArrayBuffer): Promise<Axis[]> {
  try {
    const fvar = await findTable(new DataView(bytes), "fvar");

    return fvar ? parseFvar(fvar) : [];
  } catch (error) {
    if (error instanceof FontFormatError) throw error;

    // Out-of-bounds reads and failed inflates both mean a bad file
    throw new FontFormatError("Font file is truncated or corrupt");
  }
}

// ---------------------------------------------------------------------
// Containers
// ---------------------------------------------------------------------

const SIGNATURE = {
  trueType: 0x00010000,
  appleTrueType: 0x74727565, // 'true'
  openType: 0x4f54544f, // 'OTTO'
  collection: 0x74746366, // 'ttcf'
  woff: 0x774f4646, // 'wOFF'
  woff2: 0x774f4632, // 'wOF2'
} as const;

/** Locate one table's bytes, whatever container the font uses. */
async function findTable(
  font: DataView,
  tag: string,
): Promise<DataView | null> {
  switch (font.getUint32(0)) {
    case SIGNATURE.trueType:
    case SIGNATURE.appleTrueType:
    case SIGNATURE.openType:
      return findSfntTable(font, tag);

    case SIGNATURE.woff:
      return findWoffTable(font, tag);

    case SIGNATURE.woff2:
      return findWoff2Table(font, tag);

    case SIGNATURE.collection:
      throw new FontFormatError("Font collections are not supported");

    default:
      throw new FontFormatError("Not a TTF, OTF, WOFF or WOFF2 file");
  }
}

/** sfnt: 12-byte header, then 16-byte table records. */
function findSfntTable(font: DataView, tag: string): DataView | null {
  const tableCount = font.getUint16(4);

  for (let i = 0; i < tableCount; i++) {
    const record = 12 + i * 16;
    if (readTag(font, record) !== tag) continue;

    return slice(font, font.getUint32(record + 8), font.getUint32(record + 12));
  }

  return null;
}

/** WOFF: 44-byte header, then 20-byte records; tables zlib-packed. */
async function findWoffTable(
  font: DataView,
  tag: string,
): Promise<DataView | null> {
  const tableCount = font.getUint16(12);

  for (let i = 0; i < tableCount; i++) {
    const record = 44 + i * 20;
    if (readTag(font, record) !== tag) continue;

    const packedLength = font.getUint32(record + 8);
    const length = font.getUint32(record + 12);
    const packed = slice(font, font.getUint32(record + 4), packedLength);

    // A table is stored raw when packing wouldn't shrink it
    return packedLength < length ? decompress(packed, "deflate") : packed;
  }

  return null;
}

// Tags a WOFF2 directory entry may name by index instead of spelling out
const WOFF2_KNOWN_TAGS =
  "cmapheadhheahmtxmaxpnameOS/2postcvt fpgmglyflocaprepCFF VORGEBDT" +
  "EBLCgasphdmxkernLTSHPCLTVDMXvheavmtxBASEGDEFGPOSGSUBEBSCJSTFMATH" +
  "CBDTCBLCCOLRCPALSVG sbixacntavarbdatblocbslncvarfdscfeatfmtxfvar" +
  "gvarhstyjustlcarmortmorxopbdproptrakZapfSilfGlatGlocFeatSill";

const WOFF2_SPELLED_OUT_TAG = 63;

/**
 * WOFF2: 48-byte header, a variable-length directory, then all tables
 * in directory order as a single Brotli stream.
 */
async function findWoff2Table(
  font: DataView,
  tag: string,
): Promise<DataView | null> {
  if (font.getUint32(4) === SIGNATURE.collection) {
    throw new FontFormatError("Font collections are not supported");
  }

  const tableCount = font.getUint16(12);
  const packedLength = font.getUint32(20);

  let cursor = 48;
  let tableOffset = 0;
  let found: { offset: number; length: number } | null = null;

  /** Read a UIntBase128: 7 bits per byte, high bit means "more". */
  const readBase128 = (): number => {
    let value = 0;

    for (let i = 0; i < 5; i++) {
      const byte = font.getUint8(cursor++);
      value = value * 128 + (byte & 0x7f);

      if ((byte & 0x80) === 0) return value;
    }

    throw new FontFormatError("Font file is truncated or corrupt");
  };

  for (let i = 0; i < tableCount; i++) {
    const flags = font.getUint8(cursor++);
    const tagIndex = flags & 0x3f;
    const transformVersion = flags >> 6;

    let entryTag: string;
    if (tagIndex === WOFF2_SPELLED_OUT_TAG) {
      entryTag = readTag(font, cursor);
      cursor += 4;
    } else {
      entryTag = WOFF2_KNOWN_TAGS.slice(tagIndex * 4, tagIndex * 4 + 4);
    }

    // `glyf` and `loca` are transformed at version 0, the rest at
    // any other version. A transformed table stores its own length.
    const outlines = entryTag === "glyf" || entryTag === "loca";
    const transformed = outlines
      ? transformVersion === 0
      : transformVersion !== 0;

    const originalLength = readBase128();
    const length = transformed ? readBase128() : originalLength;

    if (entryTag === tag) found = { offset: tableOffset, length };
    tableOffset += length;
  }

  if (!found) return null;

  const tables = await decompress(slice(font, cursor, packedLength), "brotli");

  return slice(tables, found.offset, found.length);
}

// ---------------------------------------------------------------------
// fvar
// ---------------------------------------------------------------------

/** Decode the axis records of an `fvar` table. */
function parseFvar(fvar: DataView): Axis[] {
  const axesOffset = fvar.getUint16(4);
  const axisCount = fvar.getUint16(8);
  const axisSize = fvar.getUint16(10);

  const axes: Axis[] = [];

  for (let i = 0; i < axisCount; i++) {
    const record = axesOffset + i * axisSize;

    axes.push({
      tag: readTag(fvar, record),
      min: readFixed(fvar, record + 4),
      default: readFixed(fvar, record + 8),
      max: readFixed(fvar, record + 12),
    });
  }

  return axes;
}

// ---------------------------------------------------------------------
// Bytes
// ---------------------------------------------------------------------

/** Read a four-character table or axis tag. */
function readTag(view: DataView, offset: number): string {
  return String.fromCharCode(
    view.getUint8(offset),
    view.getUint8(offset + 1),
    view.getUint8(offset + 2),
    view.getUint8(offset + 3),
  );
}

/** Read a 16.16 fixed-point number. */
function readFixed(view: DataView, offset: number): number {
  return view.getInt32(offset) / 0x10000;
}

/** Sub-view of `view`; throws `RangeError` past its end. */
function slice(view: DataView, offset: number, length: number): DataView {
  return new DataView(view.buffer, view.byteOffset + offset, length);
}

/** Inflate `packed` with the platform's `DecompressionStream`. */
async function decompress(
  packed: DataView,
  format: "deflate" | "brotli",
): Promise<DataView> {
  let inflater: DecompressionStream;

  try {
    inflater = new DecompressionStream(format as CompressionFormat);
  } catch {
    const container = format === "brotli" ? "WOFF2" : "WOFF";

    throw new FontFormatError(
      `This browser can't unpack ${container} files; load a TTF or OTF`,
    );
  }

  const bytes = new Uint8Array(packed.byteLength);
  bytes.set(new Uint8Array(packed.buffer, packed.byteOffset, bytes.length));

  const inflated = new Blob([bytes]).stream().pipeThrough(inflater);

  return new DataView(await new Response(inflated).arrayBuffer());
}
