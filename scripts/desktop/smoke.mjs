/**
 * Check that the desktop app works where it runs, by what only the
 * whole of it can do:
 *
 *     npm run smoke:desktop            # the app built from the sources
 *     npm run smoke:desktop -- <program> [<argument>…]
 *
 * It stops at the first check that fails, with an exit code of 1. The
 * network isn't needed. Needs a display.
 */

// @ts-check

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { builtApp, DesktopApp } from "./app.mjs";
import { family, kindOf } from "./processes.mjs";

// Of the core's own tests; it has a letter A, and a weight axis
const FONT = fileURLToPath(
  new URL("../../core/tests/fixtures/variable.ttf", import.meta.url),
);

// The first listing reads every font file: a slow Mac takes a minute
const LISTING_TIMEOUT_MS = 5 * 60_000;

const LETTER = "A";
const SEARCH = `document.querySelector('[aria-label="Search fonts"]')`;

const command = process.argv.slice(2);

const app = await DesktopApp.launch(
  command.length > 0 ? command : builtApp(),
);

try {
  await check("the UI loads", uiLoads);
  await check("the Library lists fonts", libraryLists);
  await check("installed fonts are listed", installedFontsListed);
  await check("the core reads a dropped font file", dropRead);
  await check("a character is copied", characterCopied);

  if (process.platform === "linux") await check("the sandbox", sandboxed);

  await check("nothing failed on the way", nothingFailed);
} catch (error) {
  console.error(await app.evaluate("document.body.innerText"), app.errors);

  throw error;
} finally {
  await app.close();
}

/**
 * Run a check and print what it found.
 *
 * @param {string} name
 * @param {() => Promise<string>} find - Throws if the check fails.
 */
async function check(name, find) {
  try {
    console.log(`ok    ${name}: ${await find()}`);
  } catch (error) {
    console.log(`FAIL  ${name}`);

    throw error;
  }
}

// ---------------------------------------------------------------------
// Checks
// ---------------------------------------------------------------------

async function uiLoads() {
  await app.until(`document.querySelector("header") !== null`);

  // A window in the background can't reach the clipboard
  await app.send("Emulation.setFocusEmulationEnabled", { enabled: true });

  return app.evaluate("location.href");
}

async function libraryLists() {
  await app.press("KeyQ");
  await app.until(`document.querySelector("[role=option]") !== null`);

  return `${await countOf("Google Fonts")} of Google Fonts`;
}

async function installedFontsListed() {
  return `${await countOf("System", LISTING_TIMEOUT_MS)} families`;
}

async function dropRead() {
  const data = { items: [], files: [FONT], dragOperationsMask: 1 };

  for (const type of ["dragEnter", "dragOver", "drop"]) {
    await app.send("Input.dispatchDragEvent", { type, x: 400, y: 400, data });
  }

  // The axes come from the file, by way of the core
  return app.until(
    String.raw`/variable\.ttf · wght \d+/.exec(document.body.innerText)?.[0]`,
  );
}

async function characterCopied() {
  const cell = `document.querySelector("[data-cp='${LETTER.codePointAt(0)}']")`;

  await app.press("KeyR");
  await app.until(`${cell} !== null`);
  await app.evaluate(`${cell}.click()`);
  await app.until(`document.body.innerText.includes("Copied")`);

  // Paste it, as a user would, to see that it is there
  await app.press("KeyQ");
  await app.until(`${SEARCH} !== null`);
  await app.evaluate(`${SEARCH}.focus()`);

  await app.send("Input.dispatchKeyEvent", {
    type: "keyDown",
    commands: ["paste"],
  });

  return app.until(`${SEARCH}.value === "${LETTER}" && ${SEARCH}.value`);
}

/** The page's process can't make every system call it likes. */
async function sandboxed() {
  // It goes without where the system refuses it one, and says so
  if (command[0]?.endsWith(".AppImage")) return "not asked of an AppImage";

  const pages = family(/** @type {number} */ (app.process.pid)).filter(
    (pid) => kindOf(pid) === "renderer",
  );

  const filtered = pages.every((pid) =>
    /^Seccomp:\s+2$/m.test(readFileSync(`/proc/${pid}/status`, "utf8")),
  );

  if (pages.length === 0 || !filtered) throw new Error("The page is free");

  return "on";
}

async function nothingFailed() {
  if (app.errors.length > 0) throw new Error("The page logged errors");

  return "no errors";
}

/**
 * How many families a source of the Library's sidebar has, once it has
 * any.
 *
 * @param {string} source
 * @param {number} [timeout] - In milliseconds.
 * @returns {Promise<number>}
 */
function countOf(source, timeout) {
  const count = `(() => {
    const item = [...document.querySelectorAll(".item")].find(
      (item) => item.querySelector(".label")?.textContent === "${source}",
    );

    const count = item?.querySelector(".trailing")?.textContent ?? "";

    return Number(count.replace(/\\D/g, ""));
  })()`;

  return app.until(count, timeout);
}
