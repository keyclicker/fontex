/**
 * Runs the desktop app for a script, from the outside: through the
 * DevTools protocol, which a packaged app speaks as well.
 */

// @ts-check

import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));

const POLL_MS = 100;
// Generous: the first start on a busy machine is slow
const DEFAULT_TIMEOUT_MS = 60_000;

/**
 * The app built from the sources, as `npm run desktop` starts it.
 *
 * @returns {string[]} The command to run.
 */
export function builtApp() {
  return [createRequire(import.meta.url)("electron"), ROOT];
}

/**
 * A running app and its page.
 *
 * @example
 * const app = await DesktopApp.launch(builtApp());
 * await app.until(`document.querySelector("h1") !== null`);
 * await app.close();
 */
export class DesktopApp {
  /** @type {Map<number, PromiseWithResolvers<any>>} */
  #calls = new Map();
  #serial = 0;

  /**
   * What the page logged as errors, oldest first. What didn't load
   * from the network isn't among them: that may not be the app's fault.
   *
   * @type {string[]}
   */
  errors = [];

  /**
   * @param {import("node:child_process").ChildProcess} process
   * @param {WebSocket} socket
   * @param {string | undefined} profile - Removed when the app closes.
   */
  constructor(process, socket, profile) {
    this.process = process;
    this.socket = socket;
    this.profile = profile;

    socket.addEventListener("message", ({ data }) =>
      this.#receive(JSON.parse(data)),
    );
  }

  /**
   * Start the app and wait for its page.
   *
   * @param {readonly string[]} command - The app, and its arguments.
   * @param {string} [profile] - Its user data; a fresh one by default,
   *   gone again with the app.
   */
  static async launch([program, ...args], profile) {
    const data = profile ?? mkdtempSync(join(tmpdir(), "fontex-"));

    const process = spawn(
      program,
      [...args, `--user-data-dir=${data}`, "--remote-debugging-port=0"],
      { stdio: ["ignore", "inherit", "pipe"] },
    );

    const port = await debuggingPort(process);

    const page = await poll("the app's page", async () => {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`);
      const targets = /** @type {any[]} */ (await response.json());

      return targets.find(
        ({ type, url }) => type === "page" && url.startsWith("app:"),
      );
    });

    const socket = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((open) => socket.addEventListener("open", open));

    const app = new DesktopApp(process, socket, profile ? undefined : data);
    await app.send("Runtime.enable");
    await app.send("Log.enable");

    return app;
  }

  /**
   * Call a DevTools protocol method on the page.
   *
   * @param {string} method
   * @param {Record<string, unknown>} [params]
   * @returns {Promise<any>}
   */
  send(method, params = {}) {
    const id = ++this.#serial;
    const call = Promise.withResolvers();

    this.#calls.set(id, call);
    this.socket.send(JSON.stringify({ id, method, params }));

    return call.promise;
  }

  /**
   * Evaluate an expression in the page, as a click would run it.
   *
   * @param {string} expression - May be a promise; its value has to
   *   survive JSON.
   * @returns {Promise<any>}
   */
  async evaluate(expression) {
    const { result, exceptionDetails } = await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });

    if (exceptionDetails) {
      const { exception, text } = exceptionDetails;

      throw new Error(exception?.description ?? text);
    }

    return result.value;
  }

  /**
   * Wait until an expression is truthy in the page.
   *
   * @param {string} expression
   * @param {number} [timeout] - In milliseconds.
   * @returns {Promise<any>} Its value.
   */
  until(expression, timeout) {
    return poll(expression, () => this.evaluate(expression), timeout);
  }

  /**
   * Press a key outside any field.
   *
   * @param {string} code
   */
  async press(code) {
    await this.evaluate(`(() => {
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

  /** Quit the app, as closing its window does. */
  async close() {
    const exited = new Promise((done) => this.process.once("exit", done));

    this.socket.close();
    this.process.kill();
    await exited;

    if (this.profile) {
      rmSync(this.profile, { recursive: true, force: true, maxRetries: 5 });
    }
  }

  /** @param {any} message */
  #receive({ id, result, error, method, params }) {
    if (id !== undefined) {
      const call = this.#calls.get(id);
      this.#calls.delete(id);

      if (error) call?.reject(new Error(error.message));
      else call?.resolve(result);

      return;
    }

    if (method === "Log.entryAdded") {
      const { level, source, text } = params.entry;

      if (level === "error" && source !== "network") this.errors.push(text);
    }

    if (method === "Runtime.exceptionThrown") {
      const { exception, text } = params.exceptionDetails;

      this.errors.push(exception?.description ?? text);
    }
  }
}

/**
 * Wait until a check answers with something truthy.
 *
 * @template T
 * @param {string} what - Named when it never does.
 * @param {() => Promise<T>} check
 * @param {number} [timeout] - In milliseconds.
 * @returns {Promise<T>}
 */
export async function poll(what, check, timeout = DEFAULT_TIMEOUT_MS) {
  const end = Date.now() + timeout;

  while (Date.now() < end) {
    const value = await check();
    if (value) return value;

    await sleep(POLL_MS);
  }

  throw new Error(`Waited ${timeout} ms for ${what}`);
}

/**
 * The port the app listens on for DevTools, as it says on start.
 *
 * @param {import("node:child_process").ChildProcess} process
 * @returns {Promise<string>}
 */
function debuggingPort(process) {
  return new Promise((resolve, reject) => {
    let log = "";

    process.stderr?.setEncoding("utf8").on("data", (text) => {
      log += text;

      const port = /DevTools listening on ws:\/\/[^:]+:(\d+)/.exec(log)?.[1];
      if (port) resolve(port);
    });

    process.once("error", reject);
    process.once("exit", (code) => {
      reject(new Error(`The app quit at once, with ${code}:\n${log}`));
    });
  });
}
