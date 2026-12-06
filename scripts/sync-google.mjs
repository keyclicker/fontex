/**
 * Refresh `src/catalog/google-fonts.json`, the Google Fonts listing
 * the app ships with. Run it with `npm run sync:google`.
 *
 * Google's metadata can't be fetched from a page (no CORS headers),
 * hence a committed snapshot. Licences aren't in that metadata: they
 * come from the directory layout of the `google/fonts` repo.
 *
 * Google answers from two datasets whose popularity ranks differ a
 * little, so two runs in a row may disagree on many `p` values.
 */

// @ts-check

import { writeFileSync } from "node:fs";

/**
 * @import { GoogleSnapshot, SnapshotFamily }
 *   from "../src/catalog/google-snapshot"
 */

const METADATA_URL = "https://fonts.google.com/metadata/fonts";
const REPO_TREES = "https://api.github.com/repos/google/fonts/git/trees";
const OUTPUT = new URL("../src/catalog/google-fonts.json", import.meta.url);

/**
 * `google/fonts` top-level directory → SPDX id.
 *
 * @type {Record<string, string>}
 */
const LICENSES = {
  ofl: "OFL-1.1",
  apache: "Apache-2.0",
  ufl: "UFL-1.0",
};

/** @type {Record<string, SnapshotFamily["c"]>} */
const CATEGORIES = {
  "Sans Serif": "sans",
  Serif: "serif",
  Monospace: "mono",
  Display: "display",
  Handwriting: "handwriting",
};

/**
 * The fields we read from one entry of `familyMetadataList`. The keys
 * of `fonts` are styles: `400`, `700i`.
 *
 * @typedef {object} MetadataFamily
 * @property {string} family
 * @property {string} category
 * @property {string[]} subsets
 * @property {Record<string, unknown>} fonts
 * @property {{ tag: string, min: number, max: number,
 *   defaultValue: number }[]} axes
 * @property {string[]} designers
 * @property {number} popularity
 */

/**
 * @typedef {object} GitTree
 * @property {{ path: string, sha: string }[]} tree
 * @property {boolean} truncated
 */

/**
 * @template T
 * @param {string} url
 * @returns {Promise<T>}
 */
async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);

  // Google guards some JSON endpoints with a `)]}'` first line
  const text = await response.text();

  return JSON.parse(text.replace(/^\)\]\}'/, ""));
}

/**
 * Map a repo directory name (`sourceserif4`) to its licence.
 *
 * @returns {Promise<Map<string, string>>}
 */
async function fetchLicenses() {
  /** @type {GitTree} */
  const root = await fetchJson(`${REPO_TREES}/main`);
  const licenses = new Map();

  for (const [dir, license] of Object.entries(LICENSES)) {
    const sha = root.tree.find((entry) => entry.path === dir)?.sha;
    if (!sha) throw new Error(`google/fonts has no ${dir}/ directory`);

    /** @type {GitTree} */
    const families = await fetchJson(`${REPO_TREES}/${sha}`);
    if (families.truncated) throw new Error(`${dir}/ listing is truncated`);

    for (const entry of families.tree) licenses.set(entry.path, license);
  }

  return licenses;
}

/**
 * Weights of the upright (`italic: false`) or italic styles.
 *
 * @param {MetadataFamily} family
 * @param {boolean} italic
 */
function weightsOf(family, italic) {
  return Object.keys(family.fonts)
    .filter((style) => style.endsWith("i") === italic)
    .map((style) => parseInt(style, 10))
    .sort((a, b) => a - b);
}

/**
 * @param {MetadataFamily} family
 * @param {string[]} subsets - The snapshot's subset table.
 * @param {Map<string, string>} licenses
 * @returns {SnapshotFamily}
 */
function encode(family, subsets, licenses) {
  const category = CATEGORIES[family.category];
  if (!category) throw new Error(`Unknown category: ${family.category}`);

  const weights = weightsOf(family, false);
  const italics = weightsOf(family, true);
  const license = licenses.get(family.family.toLowerCase().replace(/\W/g, ""));

  /** @type {SnapshotFamily} */
  const row = { n: family.family, c: category, w: weights };

  // Italics usually mirror the uprights: say so in one character
  if (italics.length > 0)
    row.i = italics.join() === weights.join() ? 1 : italics;

  if (family.axes.length > 0) {
    row.a = family.axes.map((axis) => [
      axis.tag,
      axis.min,
      axis.defaultValue,
      axis.max,
    ]);
  }

  row.d = family.designers;
  row.s = family.subsets
    .filter((subset) => subset !== "menu")
    .map((subset) => subsets.indexOf(subset));
  row.p = family.popularity;
  if (license) row.l = license;

  return row;
}

/** @type {{ familyMetadataList: MetadataFamily[] }} */
const metadata = await fetchJson(METADATA_URL);
const licenses = await fetchLicenses();

const list = metadata.familyMetadataList.sort((a, b) =>
  a.family < b.family ? -1 : 1,
);

const subsets = [...new Set(list.flatMap((family) => family.subsets))]
  .filter((subset) => subset !== "menu")
  .sort();

const families = list.map((family) => encode(family, subsets, licenses));

/** @type {GoogleSnapshot} */
const snapshot = {
  synced: new Date().toISOString().slice(0, 10),
  subsets,
  families,
};

// One family per line: small file, readable diffs
const { families: rows, ...header } = snapshot;
const json =
  JSON.stringify(header).slice(0, -1) +
  ',"families":[\n' +
  rows.map((row) => JSON.stringify(row)).join(",\n") +
  "\n]}\n";

writeFileSync(OUTPUT, json);

const unlicensed = families.filter((family) => !family.l).length;

console.log(
  `${families.length} families, ${(json.length / 1024).toFixed(0)} KB, ` +
    `${unlicensed} without a licence`,
);
