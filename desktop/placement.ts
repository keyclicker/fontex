/** Where the window stood when it was last closed, kept in a file. */

import { readFileSync, writeFileSync } from "node:fs";

/** A rectangle on the desktop, in Electron's screen units. */
export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** What is remembered about the window. */
export interface Placement {
  /** Its place while neither maximized nor full screen. */
  bounds: Bounds;
  maximized: boolean;

  /** The page's own colour, to open in: `#rrggbb`. */
  background: string;
}

// A window this far onto a display can still be grabbed and moved
const REACHABLE = 80;

/** @returns `undefined` when nothing usable is remembered. */
export function readPlacement(path: string): Placement | undefined {
  try {
    const saved = JSON.parse(readFileSync(path, "utf8")) as Placement;
    const { x, y, width, height } = saved.bounds;

    return [x, y, width, height].every(Number.isFinite) ? saved : undefined;
  } catch {
    return undefined;
  }
}

/** Remember a placement. One that can't be written is forgotten. */
export function writePlacement(path: string, placement: Placement): void {
  try {
    writeFileSync(path, JSON.stringify(placement));
  } catch {
    // The next start opens the window at its default place
  }
}

/**
 * Whether a window at `bounds` can be reached: its top edge, which it
 * is moved by, shows on a display. A monitor may be gone since.
 *
 * @param displays - The area of each display.
 */
export function isReachable(
  bounds: Bounds,
  displays: readonly Bounds[],
): boolean {
  return displays.some((display) => {
    const shown =
      Math.min(bounds.x + bounds.width, display.x + display.width) -
      Math.max(bounds.x, display.x);

    return (
      shown >= REACHABLE &&
      bounds.y >= display.y &&
      bounds.y <= display.y + display.height - REACHABLE
    );
  });
}
