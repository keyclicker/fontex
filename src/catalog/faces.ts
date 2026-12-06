/** Page-side font plumbing shared by the sources. */

import { FontReadError } from "../core";

/**
 * Load a face and register it with the page.
 *
 * @param family - CSS `font-family` to register under.
 * @param source - Font bytes, or the URL of a font file. The URL's
 *   server must allow cross-origin reads: fonts are always fetched
 *   with CORS.
 * @throws {FontReadError} If the fetch fails or the browser rejects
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
    throw new FontReadError(
      "malformed",
      typeof source === "string"
        ? `Couldn't load ${source}`
        : "The browser rejected this font",
    );
  }

  document.fonts.add(face);

  return face;
}

/**
 * Register a face without fetching it: the browser does that when a
 * text first needs it, and never for a face nothing shows.
 *
 * @param family - CSS `font-family` to register under.
 * @param url - A font file; see {@link addFace} about CORS.
 */
export function lazyFace(
  family: string,
  url: string,
  descriptors: FontFaceDescriptors,
): FontFace {
  const face = new FontFace(family, `url("${url}")`, descriptors);

  document.fonts.add(face);

  return face;
}

/** Take faces off the page, so the browser can free their fonts. */
export function removeFaces(faces: readonly FontFace[]): void {
  for (const face of faces) document.fonts.delete(face);
}
