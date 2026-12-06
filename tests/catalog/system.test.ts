import { describe, expect, it } from "vitest";

import { SystemSource } from "../../src/catalog";
import {
  groupLocalFonts,
  type LocalFont,
  type LocalFontsApi,
} from "../../src/catalog/system";
import type { Family } from "../../src/catalog";
import type { Axis } from "../../src/fonts/axes";

const WGHT: Axis = { tag: "wght", min: 100, default: 400, max: 800 };
const WDTH: Axis = { tag: "wdth", min: 75, default: 100, max: 100 };

// ---------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------

/**
 * A bare sfnt holding an `fvar` table with `axes`.
 *
 * @param size - Pad the file to this many bytes.
 * @param checksum - Stands in for what tells two fonts apart.
 */
function fontFile(axes: Axis[], size = 0, checksum = 0): Blob {
  const fvar = new DataView(new ArrayBuffer(16 + axes.length * 20));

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

  const length = Math.max(size, 28 + fvar.byteLength);
  const font = new DataView(new ArrayBuffer(length));

  font.setUint32(0, 0x00010000);
  font.setUint16(4, 1); // numTables
  writeTag(font, 12, axes.length ? "fvar" : "head");
  font.setUint32(16, checksum);
  font.setUint32(20, 28); // offset
  font.setUint32(24, fvar.byteLength);
  new Uint8Array(font.buffer).set(new Uint8Array(fvar.buffer), 28);

  return new Blob([font.buffer]);
}

/** What a font collection looks like to the reader: unsupported. */
function collectionFile(): Blob {
  return new Blob(["ttcf", new Uint8Array(64)]);
}

function writeTag(view: DataView, offset: number, tag: string): void {
  for (let i = 0; i < 4; i++) view.setUint8(offset + i, tag.charCodeAt(i));
}

function face(family: string, style: string, file: Blob): LocalFont {
  return { family, style, blob: async () => file };
}

function fakeApi(
  state: PermissionState,
  faces: LocalFont[] = [],
): LocalFontsApi {
  return { query: async () => faces, permission: async () => state };
}

// ---------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------

/** Group faces and keep only the family records. */
async function familiesOf(faces: LocalFont[]): Promise<Family[]> {
  return (await groupLocalFonts(faces)).map(({ family }) => family);
}

describe("groupLocalFonts", () => {
  it("groups faces into families with their weights and italics", async () => {
    const families = await familiesOf([
      face("DejaVu Sans", "Book", fontFile([], 100)),
      face("DejaVu Sans", "Bold", fontFile([], 101)),
      face("DejaVu Sans", "Bold Oblique", fontFile([], 102)),
      face("DejaVu Sans", "Condensed Bold", fontFile([], 103)),
      face("Hack", "Regular", fontFile([], 104)),
    ]);

    expect(families).toEqual([
      {
        id: "system:dejavu-sans",
        source: "system",
        name: "DejaVu Sans",
        axes: [],
        weights: [400, 700],
        italics: [700],
      },
      {
        id: "system:hack",
        source: "system",
        name: "Hack",
        axes: [],
        weights: [400],
        italics: [],
      },
    ]);
  });

  it("reads a variable family's files once, whatever its instances", async () => {
    let reads = 0;

    /** A blob that counts whole-file reads. */
    class CountedBlob extends Blob {
      override arrayBuffer(): Promise<ArrayBuffer> {
        reads++;

        return super.arrayBuffer();
      }
    }

    const roman = new CountedBlob([fontFile([WGHT, WDTH], 200)]);
    const italic = new CountedBlob([fontFile([{ ...WGHT, max: 900 }], 300)]);

    const [ubuntu] = await groupLocalFonts([
      face("Ubuntu Sans", "Thin", roman),
      face("Ubuntu Sans", "Regular", roman),
      face("Ubuntu Sans", "ExtraBold", roman),
      face("Ubuntu Sans", "Italic", italic),
      face("Ubuntu Sans", "Bold Italic", italic),
    ]);

    expect(reads).toBe(2);

    // The wider `wght` range wins
    expect(ubuntu.family).toMatchObject({
      axes: [{ ...WGHT, max: 900 }, WDTH],
      weights: [100, 400, 800],
      italics: [400, 700],
    });
    expect(ubuntu.files).toMatchObject([
      { blob: roman, italic: false, weights: [100, 400, 800] },
      { blob: italic, italic: true, weights: [400, 700] },
    ]);
  });

  it("tells files of the same size apart", async () => {
    const [plain] = await familiesOf([
      face("Plain", "Bold", fontFile([], 100, 1)),
      face("Plain", "Bold Italic", fontFile([], 100, 2)),
    ]);

    expect(plain).toMatchObject({ weights: [700], italics: [700] });
  });

  it("counts italic instances of an upright file as uprights", async () => {
    const slanted = fontFile([
      WGHT,
      { tag: "slnt", min: -10, default: 0, max: 0 },
    ]);

    const [recursive] = await familiesOf([
      face("Recursive", "Regular", slanted),
      face("Recursive", "Bold Italic", slanted),
    ]);

    // No italic file: slanting is the `slnt` axis's job
    expect(recursive).toMatchObject({ weights: [400, 700], italics: [] });
  });

  it("leaves axes unknown when no file can be read", async () => {
    const [noto] = await familiesOf([
      face("Noto Sans CJK JP", "Regular", collectionFile()),
    ]);

    expect(noto.axes).toBeUndefined();
    expect(noto.weights).toEqual([400]);
  });
});

describe("SystemSource", () => {
  it("is unavailable where the API doesn't exist", async () => {
    const source = new SystemSource({ permission: async () => "prompt" });

    expect(await source.status()).toBe("unavailable");
    expect(await source.connect()).toBe("unavailable");
    expect(await source.list()).toEqual([]);
  });

  it("maps the permission to a status", async () => {
    expect(await new SystemSource(fakeApi("granted")).status()).toBe("ready");
    expect(await new SystemSource(fakeApi("denied")).status()).toBe("denied");
    expect(await new SystemSource(fakeApi("prompt")).status()).toBe(
      "needs-permission",
    );
  });

  it("needs permission when the browser can't say", async () => {
    const source = new SystemSource({
      query: async () => [],
      permission: async () => {
        throw new TypeError("unknown permission");
      },
    });

    expect(await source.status()).toBe("needs-permission");
  });

  it("lists nothing, and doesn't prompt, before it is connected", async () => {
    let prompts = 0;
    const source = new SystemSource({
      query: async () => (prompts++, []),
      permission: async () => "prompt",
    });

    expect(await source.list()).toEqual([]);
    expect(prompts).toBe(0);
  });

  it("connects, announces it and lists", async () => {
    let state: PermissionState = "prompt";
    const hack = face("Hack", "Regular", fontFile([]));

    const source = new SystemSource({
      query: async () => ((state = "granted"), [hack]),
      permission: async () => state,
    });

    let announced = 0;
    source.subscribe(() => announced++);

    expect(await source.connect()).toBe("ready");
    expect(announced).toBe(1);
    expect((await source.list()).map(({ id }) => id)).toEqual(["system:hack"]);
  });

  it("reports a refused prompt without throwing", async () => {
    let state: PermissionState = "prompt";

    const source = new SystemSource({
      query: async () => {
        state = "denied";
        throw new DOMException("Blocked", "NotAllowedError");
      },
      permission: async () => state,
    });

    expect(await source.connect()).toBe("denied");
    expect(await source.list()).toEqual([]);
  });

  it("renders a static family under its own name", async () => {
    const source = new SystemSource(fakeApi("granted"));
    const [dejavu] = await familiesOf([
      face("DejaVu Sans", "Book", fontFile([], 100, 1)),
      face("DejaVu Sans", "Bold", fontFile([], 100, 2)),
    ]);

    expect(await source.load(dejavu)).toEqual({
      id: "system:dejavu-sans",
      label: "DejaVu Sans",
      family: "DejaVu Sans",
      axes: [
        { tag: "wght", min: 400, default: 400, max: 700, stops: [400, 700] },
      ],
    });
    expect(source.preview(dejavu)).toBe("DejaVu Sans");
  });

  it("keeps a family out of a passing row until it was drawn", async () => {
    const source = new SystemSource(fakeApi("granted"));
    const [hack] = await familiesOf([face("Hack", "Regular", fontFile([]))]);

    expect(source.preview(hack, "Hack", false)).toBe("");

    source.preview(hack);
    expect(source.preview(hack, "Hack", false)).toBe("Hack");
  });

  it("reports how far a listing has got", async () => {
    const source = new SystemSource(
      fakeApi("granted", [
        face("Hack", "Regular", fontFile([], 100, 1)),
        face("Lato", "Regular", fontFile([], 100, 2)),
      ]),
    );

    const steps: unknown[] = [];
    source.watchProgress(() => steps.push(source.progress));

    await source.list();

    expect(steps).toEqual([
      { done: 1, total: 2 },
      { done: 2, total: 2 },
      undefined,
    ]);
  });
});
