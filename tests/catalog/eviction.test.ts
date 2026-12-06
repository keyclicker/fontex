import { describe, expect, it } from "vitest";

import { type Evictable, evictions } from "../../src/catalog/eviction";

/** An idle entry of size 10; `used` orders them. */
const entry = (key: string, used: number, more: Partial<Evictable> = {}) => ({
  key,
  size: 10,
  used,
  held: false,
  ...more,
});

describe("evictions", () => {
  it("drops nothing while everything fits", () => {
    expect(evictions([entry("a", 1), entry("b", 2)], 20)).toEqual([]);
  });

  it("drops the least recently used first, until the rest fits", () => {
    const entries = [entry("new", 3), entry("old", 1), entry("mid", 2)];

    expect(evictions(entries, 25)).toEqual(["old"]);
    expect(evictions(entries, 10)).toEqual(["old", "mid"]);
  });

  it("goes by size, not by count", () => {
    const entries = [entry("big", 1, { size: 90 }), entry("small", 2)];

    expect(evictions(entries, 50)).toEqual(["big"]);
  });

  it("never drops what is held", () => {
    const entries = [
      entry("shown", 1, { held: true }),
      entry("old", 2),
      entry("new", 3),
    ];

    expect(evictions(entries, 20)).toEqual(["old"]);
  });

  it("counts what is held toward the budget", () => {
    const entries = [
      entry("shown", 9, { held: true, size: 30 }),
      entry("a", 1),
    ];

    // The held one alone is over: everything else goes, and it stays
    expect(evictions(entries, 20)).toEqual(["a"]);
  });

  it("drops every idle entry on a budget of nothing", () => {
    const entries = [
      entry("a", 2),
      entry("b", 1, { held: true }),
      entry("c", 3),
    ];

    expect(evictions(entries, 0)).toEqual(["a", "c"]);
  });
});
