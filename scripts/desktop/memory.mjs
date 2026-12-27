/**
 * Measure the desktop app's memory through a long session, on Linux:
 *
 *     npm run measure:memory             # the app built from the sources
 *     npm run measure:memory -- <program> [<argument>…]
 *
 * Prints the memory each process holds, in MB, swapped out or not. A
 * page two processes share counts half for each (PSS), so the sum is
 * what the app costs.
 *
 * `files` is apart: what the app has mapped from disk, its own code
 * for the most part. The system drops those pages when it is short of
 * memory, so they say as much about the machine as about the app.
 * Graphics memory isn't measured.
 *
 * Needs a display, the network, and `sudo`: the kernel hides the
 * memory map of a sandboxed process.
 */

// @ts-check

import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

import { builtApp, DesktopApp } from "./app.mjs";

const SECOND = 1000;
const MINUTE = 60 * SECOND;

// Fonts, timers and garbage come to rest within it
const SETTLE_MS = 20 * SECOND;

// About as fast as a hand scrolls: the rows get to fetch previews
const SCROLL_PAUSE_MS = 250;

const OPENED_FONTS = 50;

// One per layer, a large CJK family among them. Not Inter, which has a
// layer from the start: its key would take it off
const COMPARED_FONTS = [
  "Noto Sans SC",
  "Source Serif 4",
  "Roboto Flex",
  "Lora",
];

const COMPARED_TEXT =
  "The quick brown fox jumps over the lazy dog. 天地玄黃宇宙洪荒" +
  "日月盈昃辰宿列張寒來暑往秋收冬藏閏餘成歲律呂調陽雲騰致雨露結為霜 " +
  "Привіт, світе. 金生麗水玉出崑岡劍號巨闕珠稱夜光果珍李柰菜重芥薑 ";

// The Library's list, apart from the layers pinned above it
const LIST = `document.querySelector('[aria-label="Fonts"]')`;

/** Processes in the order the table shows them. */
const KINDS = ["browser", "gpu-process", "renderer", "utility", "zygote"];

// ---------------------------------------------------------------------
// The session
// ---------------------------------------------------------------------

const command = process.argv.slice(2);

const app = await DesktopApp.launch(
  command.length > 0 ? command : builtApp(),
);

console.log(["", ...KINDS, "total", "files"].map(cell).join(""));

try {
  await session();
} finally {
  await app.close();
}

/** Use the app as a long sitting would, and report along the way. */
async function session() {
  await app.until(`document.querySelector("header") !== null`);
  await report("idle after start");

  await scrollLibrary();
  await report("whole Library scrolled");

  await openFonts();
  await report(`${OPENED_FONTS} fonts opened`);

  await compareFonts();
  await report("4 layers compared");

  await sleep(5 * MINUTE);
  await report("5 minutes later");
}

/** Scroll the Library from top to bottom, a screen at a time. */
async function scrollLibrary() {
  await press("KeyQ");
  await app.until(`${LIST}?.querySelector("[role=option]") != null`);

  while (await scrollOn()) await sleep(SCROLL_PAUSE_MS);
}

/**
 * Scroll the Library by a screen.
 *
 * @returns {Promise<boolean>} Whether there is more below.
 */
function scrollOn() {
  return app.evaluate(`(() => {
    const list = ${LIST};
    const { scrollTop, clientHeight, scrollHeight } = list;

    list.scrollTop += clientHeight;

    return scrollTop + clientHeight < scrollHeight;
  })()`);
}

/** Open the most popular fonts in Font, one after the other. */
async function openFonts() {
  await press("Home");

  for (let i = 0; i < OPENED_FONTS; i++) {
    await press("ArrowDown");
    await press("Enter");
    await drawn();

    await press("KeyQ");
  }
}

/** Fill every layer and set them side by side, in a long text. */
async function compareFonts() {
  for (const [i, name] of COMPARED_FONTS.entries()) {
    await type(`[aria-label="Search fonts"]`, name);
    await app.until(
      `${LIST}.querySelector(".name")?.textContent === ${JSON.stringify(name)}`,
    );

    await press("Home");
    await press(["KeyZ", "KeyX", "KeyC", "KeyV"][i]);
  }

  await press("KeyE");
  await type(`[aria-label="Sample text"]`, COMPARED_TEXT.repeat(10));
  await drawn();
}

// ---------------------------------------------------------------------
// The page
// ---------------------------------------------------------------------

/**
 * Press a key outside any field.
 *
 * @param {string} code
 */
async function press(code) {
  await app.evaluate(`(() => {
    document.activeElement?.blur();
    document.body.dispatchEvent(
      new KeyboardEvent("keydown", {
        code: "${code}",
        key: "${code}",
        bubbles: true,
        cancelable: true,
      }),
    );
  })()`);

  await sleep(100);
}

/**
 * Replace what a field holds.
 *
 * @param {string} selector
 * @param {string} text
 */
async function type(selector, text) {
  await app.evaluate(`(() => {
    const field = document.querySelector(${JSON.stringify(selector)});

    field.value = ${JSON.stringify(text)};
    field.dispatchEvent(new Event("input", { bubbles: true }));
  })()`);
}

/** Wait until the text on screen has its fonts. */
async function drawn() {
  await sleep(200);
  await app.until(`!document.querySelector(".font-loading")`, MINUTE);
}

// ---------------------------------------------------------------------
// The processes
// ---------------------------------------------------------------------

/**
 * Let the app settle, then print a row of the table.
 *
 * @param {string} scenario
 */
async function report(scenario) {
  await sleep(SETTLE_MS);

  /** @type {Record<string, number>} */
  const held = Object.fromEntries(KINDS.map((kind) => [kind, 0]));
  let files = 0;

  for (const pid of family(/** @type {number} */ (app.process.pid))) {
    const memory = memoryOf(pid);

    held[kindOf(pid)] += memory.held;
    files += memory.files;
  }

  const total = Object.values(held).reduce((sum, size) => sum + size, 0);
  const sizes = [...Object.values(held), total, files];
  const cells = [scenario, ...sizes.map((size) => size.toFixed(0))];

  console.log(cells.map(cell).join(""));
}

/**
 * A process and everything it started.
 *
 * @param {number} root
 * @returns {number[]}
 */
function family(root) {
  const children = Map.groupBy(
    readdirSync("/proc").filter((name) => /^\d+$/.test(name)),
    (pid) => parentOf(pid),
  );

  /** @type {(pid: number) => number[]} */
  const tree = (pid) => [
    pid,
    ...(children.get(pid) ?? []).flatMap((child) => tree(Number(child))),
  ];

  return tree(root);
}

/** @param {string} pid */
function parentOf(pid) {
  try {
    // The name before it is in brackets, and may hold anything
    const stat = readFileSync(`/proc/${pid}/stat`, "utf8");

    return Number(stat.slice(stat.lastIndexOf(")")).split(" ")[2]);
  } catch {
    // Gone since it was listed
    return undefined;
  }
}

/** @param {number} pid */
function kindOf(pid) {
  const command = readFileSync(`/proc/${pid}/cmdline`, "utf8");

  // The sandbox helper only waits for the zygote it started
  if (command.includes("chrome-sandbox")) return "zygote";

  return /--type=([\w-]+)/.exec(command)?.[1] ?? "browser";
}

/**
 * What a process holds and what it has mapped from files, in MB.
 *
 * @param {number} pid
 */
function memoryOf(pid) {
  const map = execFileSync("sudo", ["cat", `/proc/${pid}/smaps_rollup`], {
    encoding: "utf8",
  });

  /** @type {(field: string) => number} */
  const read = (field) =>
    Number(new RegExp(`^${field}:\\s+(\\d+) kB`, "m").exec(map)?.[1]) / 1024;

  return {
    held: read("Pss_Anon") + read("Pss_Shmem") + read("SwapPss"),
    files: read("Pss_File"),
  };
}

/**
 * @param {string} text
 * @param {number} column
 */
function cell(text, column) {
  return column === 0 ? text.padEnd(26) : text.padStart(13);
}
