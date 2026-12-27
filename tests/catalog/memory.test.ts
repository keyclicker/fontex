import { afterEach, describe, expect, it, vi } from "vitest";

import { FontMemory } from "../../src/catalog";

/** A memory with room for 30 bytes of families and 3 preview faces. */
function smallMemory() {
  const memory = new FontMemory({ families: 30, previews: 3 });
  const released: string[] = [];

  /** Load a family of 10 bytes. */
  const load = (id: string, size = 10): void =>
    memory.families.put(id, size, () => released.push(id));

  return { memory, released, load };
}

describe("FontMemory", () => {
  afterEach(() => vi.useRealTimers());

  it("keeps what fits the budget", () => {
    const { memory, released, load } = smallMemory();

    load("a");
    load("b");
    load("c");
    memory.families.trim();

    expect(released).toEqual([]);
    expect(memory.families.size).toBe(30);
  });

  it("releases the least recently used family beyond the budget", () => {
    const { memory, released, load } = smallMemory();

    load("a");
    load("b");
    load("c");
    load("d");
    memory.families.trim();

    expect(released).toEqual(["a"]);
    expect(memory.families.has("a")).toBe(false);
    expect(memory.families.count).toBe(3);
  });

  it("counts a family that was needed again as recent", () => {
    const { memory, released, load } = smallMemory();

    load("a");
    load("b");
    load("c");
    memory.families.touch("a");
    load("d");
    memory.families.trim();

    expect(released).toEqual(["b"]);
  });

  it("never releases a claimed family", () => {
    const { memory, released, load } = smallMemory();
    const view = {};

    memory.claim(view, ["a", "b"]);
    load("a");
    load("b");
    load("c");
    load("d");
    load("e");
    memory.families.trim();

    expect(released).toEqual(["c", "d"]);

    // Not even when asked to release everything
    memory.release();

    expect(released).toEqual(["c", "d", "e"]);
    expect(memory.families.has("a")).toBe(true);
    expect(memory.families.has("b")).toBe(true);
  });

  it("replaces an owner's claim, and counts owners per family", () => {
    const { memory } = smallMemory();
    const row = {};
    const pane = {};

    memory.claim(row, ["a"]);
    memory.claim(pane, ["a", "b"]);
    memory.claim(row, ["c"]);

    expect(memory.holds("a")).toBe(true);
    expect(memory.holds("c")).toBe(true);

    memory.claim(pane, []);
    memory.claim(row, []);

    expect(memory.holds("a")).toBe(false);
    expect(memory.holds("b")).toBe(false);
    expect(memory.holds("c")).toBe(false);
  });

  it("holds a claimed family's preview as well", () => {
    const { memory, released } = smallMemory();

    memory.claim({}, ["a"]);

    for (const id of ["a", "b", "c", "d"]) {
      memory.previews.put(id, 1, () => released.push(id));
    }
    memory.previews.trim();

    expect(released).toEqual(["b"]);
  });

  it("makes room when a loaded family takes on more", () => {
    const { memory, released, load } = smallMemory();

    load("a");
    load("b");
    load("c");
    memory.families.grow("c", 10);
    memory.families.grow("gone", 10);
    memory.families.trim();

    expect(released).toEqual(["a"]);
    expect(memory.families.size).toBe(30);
  });

  it("trims by itself a moment after it went over budget", () => {
    vi.useFakeTimers();

    const { released, load } = smallMemory();

    load("a");
    load("b");
    load("c");
    load("d");

    // Not on the spot: releases come in batches
    expect(released).toEqual([]);

    vi.runAllTimers();

    expect(released).toEqual(["a"]);
  });

  it("tells of the changes of a tick once, after it", async () => {
    const { memory, load } = smallMemory();
    const heard = vi.fn();
    memory.subscribe(heard);

    load("a");
    load("b");

    // Whoever loaded them may be drawing a row right now
    expect(heard).not.toHaveBeenCalled();

    await Promise.resolve();
    expect(heard).toHaveBeenCalledTimes(1);

    load("c");
    await Promise.resolve();
    expect(heard).toHaveBeenCalledTimes(2);
  });
});
