import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";

import { describe, expect, it } from "vitest";

import { type Axis, FontFormatError, readAxes } from "../src/fonts/axes";
import { BUNDLED_FONTS } from "../src/catalog/bundled";

const AXES: Axis[] = [
  { tag: "wght", min: 100, default: 400, max: 900 },
  { tag: "opsz", min: 14, default: 14.5, max: 32 },
  { tag: "slnt", min: -10, default: 0, max: 0 },
];

// ---------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------

/** Encode an `fvar` table holding `axes` and no named instances. */
function fvarTable(axes: Axis[]): Uint8Array {
  const table = new DataView(new ArrayBuffer(16 + axes.length * 20));

  table.setUint16(0, 1); // majorVersion
  table.setUint16(4, 16); // axesArrayOffset
  table.setUint16(8, axes.length);
  table.setUint16(10, 20); // axisSize

  axes.forEach((axis, i) => {
    const record = 16 + i * 20;

    writeTag(table, record, axis.tag);
    table.setInt32(record + 4, axis.min * 0x10000);
    table.setInt32(record + 8, axis.default * 0x10000);
    table.setInt32(record + 12, axis.max * 0x10000);
  });

  return new Uint8Array(table.buffer);
}

/** Wrap one table in a bare sfnt. */
function sfnt(tag: string, table: Uint8Array): ArrayBuffer {
  const font = new DataView(new ArrayBuffer(28 + table.length));

  font.setUint32(0, 0x00010000);
  font.setUint16(4, 1); // numTables

  writeTag(font, 12, tag);
  font.setUint32(20, 28); // offset
  font.setUint32(24, table.length);
  new Uint8Array(font.buffer).set(table, 28);

  return font.buffer;
}

/** Wrap one zlib-packed table in a WOFF. */
function woff(tag: string, table: Uint8Array): ArrayBuffer {
  const packed = deflateSync(table);
  const font = new DataView(new ArrayBuffer(64 + packed.length));

  font.setUint32(0, 0x774f4646);
  font.setUint16(12, 1); // numTables

  writeTag(font, 44, tag);
  font.setUint32(48, 64); // offset
  font.setUint32(52, packed.length);
  font.setUint32(56, table.length);
  new Uint8Array(font.buffer).set(packed, 64);

  return font.buffer;
}

function writeTag(view: DataView, offset: number, tag: string): void {
  for (let i = 0; i < 4; i++) view.setUint8(offset + i, tag.charCodeAt(i));
}

function readFile(path: string): ArrayBuffer {
  return new Uint8Array(readFileSync(path)).buffer;
}

// ---------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------

describe("readAxes", () => {
  it("reads axes from a bare sfnt", async () => {
    expect(await readAxes(sfnt("fvar", fvarTable(AXES)))).toEqual(AXES);
  });

  it("reads axes from a WOFF", async () => {
    // Enough axes that zlib really shrinks the table
    const axes = Array.from({ length: 12 }, () => AXES).flat();

    expect(await readAxes(woff("fvar", fvarTable(axes)))).toEqual(axes);
  });

  it("returns no axes for a static font", async () => {
    expect(await readAxes(sfnt("head", new Uint8Array(54)))).toEqual([]);
  });

  it("rejects a file that isn't a font", async () => {
    const text = new TextEncoder().encode("<!doctype html><html></html>");

    await expect(readAxes(text.buffer)).rejects.toThrow(FontFormatError);
  });

  it("rejects a truncated font", async () => {
    const font = sfnt("fvar", fvarTable(AXES));

    await expect(readAxes(font.slice(0, 40))).rejects.toThrow(FontFormatError);
  });
});

describe.each(BUNDLED_FONTS)("bundled $label", (font) => {
  const dir = `node_modules/@fontsource-variable/${font.slug}/files`;
  const files = readdirSync(dir).filter((name) =>
    name.endsWith("-opsz-normal.woff2"),
  );

  it.each(files)("%s has the declared axes", async (name) => {
    expect(await readAxes(readFile(join(dir, name)))).toEqual(font.axes);
  });
});
