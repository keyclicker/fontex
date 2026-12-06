/** Page-side font plumbing shared by the sources. */

import { FontFormatError } from "../fonts/axes";

/**
 * Load a face and register it with the page.
 *
 * @param family - CSS `font-family` to register under.
 * @param source - Font bytes, or the URL of a font file. The URL's
 *   server must allow cross-origin reads: fonts are always fetched
 *   with CORS.
 * @throws {FontFormatError} If the fetch fails or the browser rejects
 *   the font.
 */
export async function addFace(
  family: string,
  source: ArrayBuffer | string,
  descriptors: FontFaceDescriptors,
): Promise<FontFace> {
  const from = typeof source === "string" ? `url("${source}")` : source;
  const face = new FontFace(family, from, descriptors);

  try {
    await face.load();
  } catch {
    throw new FontFormatError(
      typeof source === "string"
        ? `Couldn't load ${source}`
        : "The browser rejected this font",
    );
  }

  document.fonts.add(face);

  return face;
}

/** Add `@font-face` rules to the page. */
export function addCss(css: string): void {
  const style = document.createElement("style");

  style.dataset.fontex = "faces";
  style.textContent = css;
  document.head.append(style);
}

/**
 * Fetch the faces of a stylesheet-declared family now, instead of on
 * first use: a knob that reaches a new weight shouldn't flash the
 * fallback font while its file downloads.
 *
 * Only the faces that cover Latin text are fetched; other scripts
 * still load when the sample first needs them.
 *
 * @param family - CSS `font-family` the rules were added under.
 * @param styles - One entry per face to fetch.
 */
export async function warmUp(
  family: string,
  styles: { weight: number; italic: boolean }[],
): Promise<void> {
  await Promise.all(
    styles.map(({ weight, italic }) => {
      const style = italic ? "italic" : "normal";

      return document.fonts.load(`${style} ${weight} 16px "${family}"`, "Aa");
    }),
  );
}
