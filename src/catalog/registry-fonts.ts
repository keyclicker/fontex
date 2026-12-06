/**
 * The registry: families we define ourselves, because Google Fonts
 * doesn't carry them or carries a lesser build.
 *
 * Rules for an entry:
 *
 * - Files come from the font's own upstream, pinned to a version.
 * - Every URL answers with `Access-Control-Allow-Origin`, or the page
 *   can't load it.
 * - A variable family declares its axes here. The app's `fvar` reader
 *   can't unpack WOFF2 in every browser, and a list needs the axes
 *   before anything is fetched.
 *
 * `npm run check:registry` fetches every file and holds it to this.
 */

import type { Axis } from "../fonts/axes";
import type { Category } from "./types";

/** One font file of a registry family. */
export interface RegistryFace {
  /** TTF, OTF, WOFF or WOFF2. */
  url: string;
  italic?: boolean;

  /** Weight of a static face; a variable one takes its `wght` range. */
  weight?: number;
}

/** A family defined by the registry. */
export interface RegistryEntry {
  /** Becomes the id: `registry:<slug>`. */
  slug: string;
  name: string;
  category?: Category;
  designers?: string[];

  /** SPDX licence id. */
  license?: string;

  /** Where the files and their version come from. */
  upstream: string;

  /** Axes every face shares, in `fvar` order. Leave out when static. */
  axes?: Axis[];
  faces: RegistryFace[];

  /** Ids of the families this one should be shown instead of. */
  replaces?: string[];
}

const JSDELIVR = "https://cdn.jsdelivr.net/gh";

export const REGISTRY: readonly RegistryEntry[] = [
  {
    // Google serves Inter with 8 OpenType features out of 39: no
    // `ss01`–`ss08`, no `cv01`–`cv14`, no `case`, `zero` or `sups`
    slug: "inter",
    name: "Inter",
    category: "sans",
    designers: ["Rasmus Andersson"],
    license: "OFL-1.1",
    upstream: "https://rsms.me/inter/ (4.1)",
    axes: [
      { tag: "opsz", min: 14, default: 14, max: 32 },
      { tag: "wght", min: 100, default: 400, max: 900 },
    ],
    faces: [
      { url: "https://rsms.me/inter/font-files/InterVariable.woff2?v=4.1" },
      {
        url: "https://rsms.me/inter/font-files/InterVariable-Italic.woff2?v=4.1",
        italic: true,
      },
    ],
    replaces: ["google:inter"],
  },
  {
    // Google's build has `wdth` and `wght` only: upstream adds an
    // optical size axis, and italic as an axis instead of a file
    slug: "mona-sans",
    name: "Mona Sans",
    category: "sans",
    designers: ["GitHub", "Degarism Studio"],
    license: "OFL-1.1",
    upstream: "https://github.com/github/mona-sans (v2.0.27)",
    axes: [
      { tag: "wdth", min: 75, default: 100, max: 125 },
      { tag: "wght", min: 200, default: 200, max: 900 },
      { tag: "opsz", min: 0, default: 0, max: 100 },
      { tag: "ital", min: 0, default: 0, max: 1 },
    ],
    faces: [
      {
        url:
          `${JSDELIVR}/github/mona-sans@v2.0.27/fonts/webfonts/variable/` +
          "MonaSansVF%5Bwdth%2Cwght%2Copsz%2Cital%5D.woff2",
      },
    ],
    replaces: ["google:mona-sans"],
  },
  {
    // Not on Google Fonts
    slug: "monaspace-neon",
    name: "Monaspace Neon",
    category: "mono",
    designers: ["GitHub Next", "Lettermatic"],
    license: "OFL-1.1",
    upstream: "https://github.com/githubnext/monaspace (v1.400)",
    axes: [
      { tag: "wght", min: 200, default: 200, max: 800 },
      { tag: "wdth", min: 100, default: 100, max: 125 },
      { tag: "slnt", min: -11, default: 0, max: 0 },
    ],
    faces: [
      {
        url:
          `${JSDELIVR}/githubnext/monaspace@v1.400/fonts/Web%20Fonts/` +
          "Variable%20Web%20Fonts/Monaspace%20Neon/" +
          "Monaspace%20Neon%20Var.woff2",
      },
    ],
  },
];
