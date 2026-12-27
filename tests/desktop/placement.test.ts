import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  type Bounds,
  isReachable,
  type Placement,
  readPlacement,
  writePlacement,
} from "../../desktop/placement";

const DISPLAY: Bounds = { x: 0, y: 25, width: 1920, height: 1055 };
const SECOND: Bounds = { x: 1920, y: 0, width: 1280, height: 1024 };

describe("isReachable", () => {
  const at = (x: number, y: number): Bounds => ({
    x,
    y,
    width: 1000,
    height: 700,
  });

  it("takes a window that stands on a display", () => {
    expect(isReachable(at(100, 100), [DISPLAY])).toBe(true);
    expect(isReachable(at(2000, 100), [DISPLAY, SECOND])).toBe(true);
  });

  it("takes one partly off the side, as long as it can be grabbed", () => {
    expect(isReachable(at(-900, 100), [DISPLAY])).toBe(true);
    expect(isReachable(at(-950, 100), [DISPLAY])).toBe(false);
  });

  it("refuses one whose top edge is above or below the display", () => {
    expect(isReachable(at(100, 0), [DISPLAY])).toBe(false);
    expect(isReachable(at(100, 1070), [DISPLAY])).toBe(false);
  });

  it("refuses one on a display that is gone", () => {
    expect(isReachable(at(2000, 100), [DISPLAY])).toBe(false);
  });
});

describe("the remembered placement", () => {
  const placement: Placement = {
    bounds: { x: 10, y: 20, width: 1000, height: 700 },
    maximized: true,
    background: "#1b1b1c",
  };

  let folder: string;
  let file: string;

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), "fontex-test-"));
    file = join(folder, "window.json");
  });

  afterEach(() => rmSync(folder, { recursive: true }));

  it("comes back as it was written", () => {
    writePlacement(file, placement);

    expect(readPlacement(file)).toEqual(placement);
  });

  it("is nothing on a first start, or when the file is damaged", () => {
    expect(readPlacement(file)).toBeUndefined();

    writeFileSync(file, "{");
    expect(readPlacement(file)).toBeUndefined();

    writeFileSync(file, `{ "bounds": { "x": null } }`);
    expect(readPlacement(file)).toBeUndefined();
  });

  it("is given up when it can't be written", () => {
    const nowhere = join(file, "nowhere");

    expect(() => writePlacement(nowhere, placement)).not.toThrow();
  });
});
