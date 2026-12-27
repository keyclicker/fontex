/**
 * Refresh `src/catalog/fontex-db.json`, what the app ships with of
 * fontex-db: the classes, and of every note what a list or a family
 * tree needs. Run it with `npm run sync:db`.
 *
 * It is taken from the newest commit, or from the one given:
 * `npm run sync:db -- <commit>`. The app reads the rest of a note from
 * that same commit when a family is opened.
 */

// @ts-check

import { writeFileSync } from "node:fs";

import { parse } from "smol-toml";

/**
 * @import {
 *   DbSnapshot, SnapshotLabel, SnapshotLink, SnapshotOutside,
 *   SnapshotRecord
 * } from "../src/catalog/db-snapshot"
 */

const REPO = "keyclicker/fontex-db";
const NEWEST = `https://api.github.com/repos/${REPO}/commits/master`;
const OUTPUT = new URL("../src/catalog/fontex-db.json", import.meta.url);

// Note files fetched at once
const BATCH = 24;

/** @type {Record<string, SnapshotLink["r"]>} */
const RELATIONS = { "based-on": "b", "inspired-by": "i" };

// ---------------------------------------------------------------------
// What fontex-db publishes
// ---------------------------------------------------------------------

/**
 * The fields we read of `dist/index.json`.
 *
 * @typedef {object} DbIndex
 * @property {DbFacet[]} facets
 * @property {{ id: string, name: string, intent?: string,
 *   traits?: string[],
 *   class: { primary?: string, sub?: string } }[]} families
 */

/**
 * One filter of the index; only `class` has these terms.
 *
 * @typedef {object} DbFacet
 * @property {string} key
 * @property {{ id: string, name: string, branch: string,
 *   definition: string, count: number,
 *   subs: { id: string, name: string }[] }[]} terms
 */

/**
 * The fields we read of `dist/notes.json`.
 *
 * @typedef {object} DbNotes
 * @property {Record<string, Note>} notes
 * @property {Record<string, Outside>} outside
 */

/**
 * @typedef {object} Label
 * @property {string} [model]
 * @property {string} [person]
 * @property {string} date
 */

/**
 * @typedef {object} Note
 * @property {string} summary
 * @property {Label} written
 * @property {Label[]} [revisions]
 * @property {{ id: string }[]} predecessors
 * @property {{ id?: string, name: string }[]} similar
 */

/**
 * @typedef {object} Outside
 * @property {string} name
 * @property {number} [year]
 * @property {boolean} [circa]
 * @property {{ id: string }[]} predecessors
 */

/**
 * The fields we read of a note's or an outside typeface's own file.
 *
 * @typedef {object} TreeFile
 * @property {{ id: string, relation: string, source: string }[]}
 *   predecessors
 */

// ---------------------------------------------------------------------
// Fetching
// ---------------------------------------------------------------------

/**
 * @param {string} url
 * @returns {Promise<string>}
 */
async function fetchText(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);

  return response.text();
}

/** The commit to take: the one given, else the newest. */
async function pickCommit() {
  const [given] = process.argv.slice(2);
  if (given && !/^[0-9a-f]{40}$/.test(given)) {
    throw new Error(`Not a full commit hash: ${given}`);
  }

  return given ?? JSON.parse(await fetchText(NEWEST)).sha;
}

const commit = await pickCommit();
const base = `https://cdn.jsdelivr.net/gh/${REPO}@${commit}`;

/** @type {DbIndex} */
const index = JSON.parse(await fetchText(`${base}/dist/index.json`));

/** @type {DbNotes} */
const { notes, outside } = JSON.parse(
  await fetchText(`${base}/dist/notes.json`),
);

/**
 * Read the links of every typeface that has predecessors, from its own
 * file: only that names the page behind each link.
 *
 * @returns {Promise<Map<string, SnapshotLink[]>>} Links by record id.
 */
async function fetchLinks() {
  /**
   * @param {string} folder
   * @param {Record<string, Note | Outside>} records
   */
  const pathsOf = (folder, records) =>
    Object.entries(records)
      .filter(([, { predecessors }]) => predecessors.length > 0)
      .map(([id]) => ({ id, path: `${folder}/${id}.toml` }));

  const files = [...pathsOf("notes", notes), ...pathsOf("outside", outside)];
  const links = new Map();

  for (let i = 0; i < files.length; i += BATCH) {
    await Promise.all(
      files.slice(i, i + BATCH).map(async ({ id, path }) => {
        const text = await fetchText(`${base}/${path}`);
        const { predecessors } = /** @type {TreeFile} */ (
          /** @type {unknown} */ (parse(text))
        );

        links.set(id, predecessors.map(encodeLink));
      }),
    );
  }

  return links;
}

// ---------------------------------------------------------------------
// Encoding
// ---------------------------------------------------------------------

const known = new Set([
  ...index.families.map(({ id }) => id),
  ...Object.keys(outside),
]);

/**
 * @param {string} id
 * @returns {string} The id, if the database has a record of it.
 */
function checked(id) {
  if (!known.has(id)) throw new Error(`No record of ${id}`);

  return id;
}

/**
 * The slug of a name, as the app makes it: `slugify` in
 * `src/catalog/names.ts`.
 *
 * @param {string} name
 */
const slugOf = (name) =>
  name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/**
 * A record's name, and its id where the name doesn't give it.
 *
 * @param {string} id
 * @param {string} name
 */
const encodeName = (id, name) =>
  slugOf(name) === id ? { n: name } : { n: name, i: id };

/**
 * @param {TreeFile["predecessors"][number]} predecessor
 * @returns {SnapshotLink}
 */
function encodeLink({ id, relation, source }) {
  const r = RELATIONS[relation];
  if (!r) throw new Error(`Unknown relation: ${relation}`);

  return { i: checked(id), r, u: source };
}

/** @type {SnapshotLabel[]} */
const labels = [];

/**
 * The index of a note's newest label in {@link labels}.
 *
 * @param {Note} note
 */
function encodeLabel({ written, revisions = [] }) {
  const { model, person, date } = revisions.at(-1) ?? written;

  const by = model ?? person;
  if (!by) throw new Error("A note nobody signed");

  const at = labels.findIndex((label) => label[0] === by && label[1] === date);

  return at < 0 ? labels.push([by, date]) - 1 : at;
}

/**
 * @param {DbIndex["families"][number]} family
 * @param {Map<string, SnapshotLink[]>} links
 * @returns {SnapshotRecord}
 */
function encodeFamily(family, links) {
  const { id, name, intent, traits } = family;
  const { primary, sub } = family.class;

  /** @type {SnapshotRecord} */
  const row = encodeName(id, name);
  const note = notes[id];
  const from = links.get(id);

  if (primary) row.c = primary;
  if (sub) row.s = sub;
  if (traits?.includes("monospaced")) row.m = 1;
  if (intent === "symbols") row.x = 1;
  if (!note) return row;

  row.t = note.summary;
  row.w = encodeLabel(note);
  if (from) row.f = from;

  row.k = note.similar.map((similar) =>
    similar.id ? checked(similar.id) : { n: similar.name },
  );

  return row;
}

/**
 * @param {string} id
 * @param {Outside} typeface
 * @param {Map<string, SnapshotLink[]>} links
 * @returns {SnapshotOutside}
 */
function encodeOutside(id, { name, year, circa }, links) {
  /** @type {SnapshotOutside} */
  const row = encodeName(id, name);
  const from = links.get(id);

  if (year) row.y = year;
  if (circa) row.a = 1;
  if (from) row.f = from;

  return row;
}

/** The classes some family has, without what only the database needs. */
function encodeClasses() {
  const facet = index.facets.find(({ key }) => key === "class");
  if (!facet) throw new Error("The index has no classes");

  return facet.terms
    .filter(({ count }) => count > 0)
    .map(({ id, name, branch, definition, subs }) => ({
      id,
      name,
      branch,
      definition,
      ...(subs.length > 0 && {
        subs: Object.fromEntries(subs.map((sub) => [sub.id, sub.name])),
      }),
    }));
}

// ---------------------------------------------------------------------
// Writing
// ---------------------------------------------------------------------

const links = await fetchLinks();

/** @type {DbSnapshot} */
const snapshot = {
  commit,
  classes: encodeClasses(),
  labels,
  outside: Object.entries(outside).map(([id, typeface]) =>
    encodeOutside(id, typeface, links),
  ),
  families: index.families.map((family) => encodeFamily(family, links)),
};

/**
 * One row per line: small file, readable diffs.
 *
 * @param {object[]} rows
 */
const lines = (rows) =>
  `[\n${rows.map((row) => JSON.stringify(row)).join(",\n")}\n]`;

const { classes, outside: beyond, families, ...header } = snapshot;
const json =
  JSON.stringify(header).slice(0, -1) +
  `,"classes":${lines(classes)}` +
  `,"outside":${lines(beyond)}` +
  `,"families":${lines(families)}}\n`;

writeFileSync(OUTPUT, json);

console.log(
  `${families.length} families, ${Object.keys(notes).length} notes, ` +
    `${beyond.length} typefaces outside, ` +
    `${(json.length / 1024).toFixed(0)} KB from ${commit.slice(0, 7)}`,
);
