/** The processes of a running app, as Linux tells about them. */

// @ts-check

import { readdirSync, readFileSync } from "node:fs";

/**
 * A process and everything it started.
 *
 * @param {number} root
 * @returns {number[]}
 */
export function family(root) {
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

/**
 * What a process does in the app: `browser` is the main one, the rest
 * are Chromium's own names.
 *
 * @param {number} pid
 * @returns {string}
 */
export function kindOf(pid) {
  const command = readFileSync(`/proc/${pid}/cmdline`, "utf8");

  // The sandbox helper only waits for the zygote it started
  if (command.includes("chrome-sandbox")) return "zygote";

  return /--type=([\w-]+)/.exec(command)?.[1] ?? "browser";
}
