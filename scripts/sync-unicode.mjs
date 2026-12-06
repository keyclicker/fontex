/**
 * Refresh `src/inspect/unicode-blocks.json`, the Unicode block list
 * the character view groups by. Run it with `npm run sync:unicode`,
 * after a new Unicode version.
 */

// @ts-check

import { writeFileSync } from "node:fs";

const BLOCKS_URL = "https://www.unicode.org/Public/UCD/latest/ucd/Blocks.txt";
const OUTPUT = new URL("../src/inspect/unicode-blocks.json", import.meta.url);

// A line of the file: `0400..04FF; Cyrillic`
const BLOCK = /^([0-9A-F]+)\.\.([0-9A-F]+); (.+)$/;

const response = await fetch(BLOCKS_URL);
if (!response.ok) throw new Error(`Blocks.txt: HTTP ${response.status}`);

const text = await response.text();
const version = text.match(/^# Blocks-([\d.]+)\.txt/)?.[1];

const blocks = text.split("\n").flatMap((line) => {
  const [, first, last, name] = line.match(BLOCK) ?? [];

  return name ? [[parseInt(first, 16), parseInt(last, 16), name]] : [];
});

if (!version || blocks.length < 300) throw new Error("Blocks.txt: unreadable");

// One block per line: a new version shows up as a short diff
const rows = blocks.map((block) => `    ${JSON.stringify(block)}`);

writeFileSync(
  OUTPUT,
  `{\n  "version": "${version}",\n  "blocks": [\n${rows.join(",\n")}\n  ]\n}\n`,
);

console.log(`Unicode ${version}: ${blocks.length} blocks`);
