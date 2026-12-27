/**
 * Build the font core: `core/` (Rust) to WebAssembly, with its JS
 * glue and TypeScript declarations, into `src/core/pkg/`. Run it with
 * `npm run build:core`; `dev`, `check`, `build` and `test` run it
 * first. A second run with nothing changed takes a moment.
 *
 * Needs:
 *
 * - `cargo` with the `wasm32-unknown-unknown` target;
 * - the `wasm-bindgen` CLI at exactly the version `core/Cargo.lock`
 *   pins: the one on `PATH` if it matches, else the one in nixpkgs.
 *
 * Environment:
 *
 * - `CARGO`: the cargo to build with. Default: `cargo`, else the
 *   newest versioned `cargo-1.NN` (Debian, Ubuntu) that has the
 *   target.
 * - `WASM_LD`: the linker, for a toolchain without `rust-lld`.
 *   Default: `wasm-ld`, else the newest `wasm-ld-NN`.
 */

// @ts-check

import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const TARGET = "wasm32-unknown-unknown";
const LINKER_VARIABLE = "CARGO_TARGET_WASM32_UNKNOWN_UNKNOWN_LINKER";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const CRATE = join(ROOT, "core");
const OUTPUT = join(ROOT, "src/core/pkg");

const BUILT = join(CRATE, "target", TARGET, "release/fontex_core.wasm");
const BOUND = join(OUTPUT, "fontex_core_bg.wasm");

// ---------------------------------------------------------------------
// Steps
// ---------------------------------------------------------------------

main();

function main() {
  const toolchain = findToolchain();

  run(
    toolchain.cargo,
    ["build", "--release", "--target", TARGET, "--features", "wasm"],
    { cwd: CRATE, env: { ...process.env, ...toolchain.env } },
  );

  // The glue is as new as the module it was made from: nothing to do
  if (modified(BOUND) >= modified(BUILT)) return;

  bind();
  report();
}

/** Write the JS glue, the declarations and the trimmed module. */
function bind() {
  const args = [
    "--target",
    "web",
    // The app inlines the module; no `new URL()` for Vite to chase
    "--omit-default-module-path",
    "--remove-name-section",
    "--remove-producers-section",
    // Lets the app give the core's memory back; see `src/core/`
    "--experimental-reset-state-function",
    "--out-dir",
    OUTPUT,
    BUILT,
  ];

  const pinned = pinnedBindgenVersion();

  if (output("wasm-bindgen", ["--version"]) === `wasm-bindgen ${pinned}`) {
    run("wasm-bindgen", args);
  } else if (output("nix", ["--version"]) !== null) {
    const attribute = `wasm-bindgen-cli_${pinned.replaceAll(".", "_")}`;

    run("nix", [
      "shell",
      `nixpkgs#${attribute}`,
      "-c",
      "wasm-bindgen",
      ...args,
    ]);
  } else {
    fail(
      `wasm-bindgen ${pinned} is not on PATH. Install it:`,
      `  cargo install wasm-bindgen-cli --version ${pinned} --locked`,
    );
  }
}

/** Say how big the module is, raw and as a server would send it. */
function report() {
  const wasm = readFileSync(BOUND);
  const kib = (/** @type {number} */ bytes) =>
    `${Math.round(bytes / 1024)} KiB`;

  console.log(
    `build:core: fontex_core_bg.wasm is ${kib(wasm.length)}, ` +
      `${kib(gzipSync(wasm, { level: 9 }).length)} gzipped`,
  );
}

// ---------------------------------------------------------------------
// Toolchain
// ---------------------------------------------------------------------

/**
 * Find a cargo that can build for wasm32, and the environment it
 * needs.
 *
 * @returns {{ cargo: string, env: Record<string, string> }}
 */
function findToolchain() {
  const cargos = process.env.CARGO
    ? [process.env.CARGO]
    : ["cargo", ...onPath(/^cargo-\d+(\.\d+)*$/)];

  if (!cargos.some((cargo) => output(cargo, ["--version"]) !== null)) {
    fail(
      "Rust is not installed: there is no `cargo` to build `core/` with.",
      "  Install it from https://rustup.rs, then:",
      `  rustup target add ${TARGET}`,
    );
  }

  for (const cargo of cargos) {
    const rustc = rustcOf(cargo);
    const libraries = output(rustc, [
      "--print",
      "target-libdir",
      "--target",
      TARGET,
    ]);

    if (libraries && existsSync(libraries)) {
      return { cargo, env: { RUSTC: rustc, ...linkerEnv(rustc) } };
    }
  }

  return fail(
    `No Rust toolchain here has the ${TARGET} target.`,
    `  Tried:           ${cargos.join(", ")}`,
    `  rustup:          rustup target add ${TARGET}`,
    "  Debian, Ubuntu:  apt install cargo-1.NN libstd-rust-1.NN-dev-wasm32 lld",
    "  Or name a cargo: CARGO=/path/to/cargo npm run build:core",
  );
}

/**
 * The compiler a cargo drives: `rustc`, or `rustc-1.NN` beside a
 * versioned `cargo-1.NN`.
 *
 * @param {string} cargo
 */
function rustcOf(cargo) {
  if (process.env.RUSTC) return process.env.RUSTC;

  const versioned = cargo.replace(/cargo(-[\d.]+)?$/, "rustc$1");

  return output(versioned, ["--version"]) === null ? "rustc" : versioned;
}

/**
 * Name a linker to cargo when the toolchain brings none.
 *
 * @param {string} rustc
 * @returns {Record<string, string>}
 */
function linkerEnv(rustc) {
  if (process.env[LINKER_VARIABLE]) return {};
  if (process.env.WASM_LD) return { [LINKER_VARIABLE]: process.env.WASM_LD };

  // rustup toolchains ship `rust-lld`; a distro's may not
  const sysroot = output(rustc, ["--print", "sysroot"]) ?? "";
  const host = /^host: (.+)$/m.exec(output(rustc, ["-vV"]) ?? "")?.[1] ?? "";

  if (existsSync(join(sysroot, "lib/rustlib", host, "bin/rust-lld"))) return {};

  const linker = ["wasm-ld", ...onPath(/^wasm-ld-\d+$/)].find(
    (name) => output(name, ["--version"]) !== null,
  );

  if (!linker) {
    fail(
      "This Rust toolchain has no linker for WebAssembly.",
      "  Install LLD (Debian, Ubuntu: apt install lld), or name one:",
      "  WASM_LD=/path/to/wasm-ld npm run build:core",
    );
  }

  return { [LINKER_VARIABLE]: linker };
}

/** The `wasm-bindgen` version `Cargo.lock` holds the crate at. */
function pinnedBindgenVersion() {
  const lock = readFileSync(join(CRATE, "Cargo.lock"), "utf8");
  const version = /name = "wasm-bindgen"\nversion = "([^"]+)"/.exec(lock)?.[1];

  return version ?? fail("core/Cargo.lock does not pin wasm-bindgen.");
}

// ---------------------------------------------------------------------
// Processes and files
// ---------------------------------------------------------------------

/**
 * Programs on `PATH` whose name matches, newest version first.
 *
 * @param {RegExp} pattern
 */
function onPath(pattern) {
  const names = (process.env.PATH ?? "")
    .split(delimiter)
    .filter((directory) => existsSync(directory))
    .flatMap((directory) => readdirSync(directory))
    .filter((name) => pattern.test(name));

  const newestFirst = new Intl.Collator("en", { numeric: true });

  return [...new Set(names)].sort(newestFirst.compare).reverse();
}

/**
 * A command's trimmed stdout, or `null` if it can't run or fails.
 *
 * @param {string} command
 * @param {string[]} args
 */
function output(command, args) {
  try {
    const options = { encoding: /** @type {const} */ ("utf8"), stdio: "pipe" };

    return execFileSync(command, args, options).trim();
  } catch {
    return null;
  }
}

/**
 * Run a build step, its output on the terminal. Its failure is ours.
 *
 * @param {string} command
 * @param {string[]} args
 * @param {import("node:child_process").SpawnSyncOptions} [options]
 */
function run(command, args, options = {}) {
  const { status } = spawnSync(command, args, { stdio: "inherit", ...options });

  if (status !== 0) fail(`\`${command} ${args[0]}\` failed: see above.`);
}

/**
 * Stop the build with a message that says what to do.
 *
 * @param {string[]} lines
 * @returns {never}
 */
function fail(...lines) {
  console.error(`\nbuild:core: ${lines.join("\n")}\n`);
  process.exit(1);
}

/**
 * Last change of a file, in milliseconds; 0 if it isn't there.
 *
 * @param {string} path
 */
function modified(path) {
  return existsSync(path) ? statSync(path).mtimeMs : 0;
}
