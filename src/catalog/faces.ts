/** Page-side font plumbing shared by the sources. */

import { FontReadError } from "../core";

/**
 * Load a face and register it with the page.
 *
 * @param family - CSS `font-family` to register under.
 * @param bytes - The font file.
 * @throws {FontReadError} If the browser rejects the font.
 */
export async function addFace(
  family: string,
  bytes: ArrayBuffer,
  descriptors: FontFaceDescriptors,
): Promise<FontFace> {
  const face = new FontFace(family, bytes, descriptors);

  try {
    await face.load();
  } catch {
    throw new FontReadError("malformed", "This font can't be drawn");
  }

  document.fonts.add(face);

  return face;
}

/**
 * Fetch a face and register it with the page. For faces that come and
 * go by the hundred: Chromium holds on to every file it fetched for a
 * face by itself, font and all, long after the face is gone.
 *
 * @param family - CSS `font-family` to register under.
 * @param url - A font file. Its server must allow cross-origin reads.
 * @throws If the file can't be fetched or the browser rejects it.
 */
export async function fetchFace(
  family: string,
  url: string,
  descriptors: FontFaceDescriptors,
): Promise<FontFace> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${url}`);

  return addFace(family, await response.arrayBuffer(), descriptors);
}

/**
 * Register a face without fetching it: the browser does that when a
 * text first needs it, and never for a face nothing shows.
 *
 * @param family - CSS `font-family` to register under.
 * @param url - A font file; see {@link fetchFace} about its server.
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
