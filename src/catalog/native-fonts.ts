/**
 * Installed fonts through the desktop app's native backend, the Rust
 * side in `src-tauri/src/fonts.rs`. It stands in for the browser's
 * Local Font Access API, which only Chromium has.
 *
 * The backend finds the fonts and reads them itself: a listing costs
 * the page no font file. One is handed over when its family loads.
 */

import { invoke } from "@tauri-apps/api/core";

import type { Axis, FontInfo } from "../core";
import { axisRanges } from "./info";
import type { LocalFont, LocalFontsApi } from "./system";

/** One installed style, as the backend's `list_fonts` returns it. */
interface InstalledFont {
  family: string;
  style: string;
  postscriptName: string;

  /** Path of its file. The backend serves no file it hasn't listed. */
  file: string;
  face: number;
  axes: Axis[];
}

/** The native backend. It is part of the app: nobody to ask for leave. */
export function nativeApi(): LocalFontsApi {
  return {
    query: async () =>
      (await invoke<InstalledFont[]>("list_fonts")).map(localFont),

    permission: async () => "granted",
  };
}

function localFont(font: InstalledFont): LocalFont {
  const { family, style, postscriptName, file, face, axes } = font;

  return {
    family,
    style,
    postscriptName,

    blob: async () =>
      new Blob([await invoke<ArrayBuffer>("font_file", { file })]),

    native: {
      file,
      face,
      axes: axisRanges(axes),
      info: () => invoke<FontInfo>("font_info", { file, face }),
    },
  };
}
