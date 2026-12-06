import { describe, expect, it } from "vitest";

import { type FaceSpec, FontCache } from "../../src/catalog/cache";
import { FakeCacheStorage } from "./fixtures";

const KB = 1024;

/** The faces of a family: one eager file, one that waits. */
function faces(name: string): FaceSpec[] {
  return [
    {
      url: `https://fonts.test/${name}-latin.woff2`,
      descriptors: { weight: "400", unicodeRange: "U+0000-00FF" },
      eager: true,
    },
    {
      url: `https://fonts.test/${name}-cyrillic.woff2`,
      descriptors: { weight: "400", unicodeRange: "U+0400-045F" },
      eager: false,
    },
  ];
}

// Every font file weighs this much
const FILE = 10 * KB;

/**
 * A cache with a scripted network.
 *
 * @param options.storage - A fresh one by default; `null` for none.
 */
async function openCache(
  options: {
    storage?: FakeCacheStorage | null;
    budget?: number;
    kept?: Set<string>;
    held?: Set<string>;
  } = {},
) {
  const { kept = new Set(), held = new Set() } = options;
  const storage =
    options.storage === null
      ? undefined
      : (options.storage ?? new FakeCacheStorage());

  const net = { online: true, requests: [] as string[] };
  let clock = 0;

  const cache = new FontCache(storage, {
    budget: options.budget,
    kept: () => kept,
    held: (id) => held.has(id),
    now: () => ++clock,

    fetch: (async (url: string) => {
      net.requests.push(url);
      if (!net.online) throw new TypeError("Failed to fetch");

      return new Response(new ArrayBuffer(FILE));
    }) as typeof fetch,
  });

  await cache.ready;

  /** Load a family the way a source does. */
  const load = (id: string) => cache.load(id, async () => faces(id));

  return { cache, storage: storage!, net, load, kept, held };
}

describe("FontCache", () => {
  it("looks empty until its storage has answered", async () => {
    const storage = new FakeCacheStorage();
    await (await openCache({ storage })).load("google:lato");

    const cache = new FontCache(storage);

    let changes = 0;
    cache.subscribe(() => changes++);

    expect(cache.has("google:lato")).toBe(false);

    await cache.ready;

    expect(cache.has("google:lato")).toBe(true);
    expect(changes).toBe(1);
  });

  it("fetches a family's eager files and stores them", async () => {
    const { cache, storage, net, load } = await openCache();

    expect(cache.has("google:lato")).toBe(false);

    const files = await load("google:lato");

    expect(net.requests).toEqual([
      "https://fonts.test/google:lato-latin.woff2",
    ]);
    expect(files.map(({ bytes }) => bytes?.byteLength)).toEqual([
      FILE,
      undefined,
    ]);

    expect(cache.has("google:lato")).toBe(true);
    expect(storage.files.size).toBe(1);
    expect(storage.families.get("google:lato")?.faces).toMatchObject([
      { url: "https://fonts.test/google:lato-latin.woff2", size: FILE },
      { url: "https://fonts.test/google:lato-cyrillic.woff2" },
    ]);
  });

  it("loads a stored family without the network, in a later session", async () => {
    const storage = new FakeCacheStorage();
    await (await openCache({ storage })).load("google:lato");

    const { cache, net } = await openCache({ storage });
    net.online = false;

    const files = await cache.load("google:lato", async () => {
      throw new Error("The manifest needs the network");
    });

    expect(net.requests).toEqual([]);
    expect(files).toMatchObject([
      { descriptors: { unicodeRange: "U+0000-00FF" } },
      { descriptors: { unicodeRange: "U+0400-045F" } },
    ]);
    expect(files[0].bytes?.byteLength).toBe(FILE);
    expect(files[1].bytes).toBeUndefined();
  });

  it("fails, and stores nothing, when a family can't be fetched", async () => {
    const { cache, storage, net, load } = await openCache();
    net.online = false;

    await expect(load("google:lato")).rejects.toThrow("Failed to fetch");

    expect(cache.has("google:lato")).toBe(false);
    expect(storage.families.size).toBe(0);
  });

  it("evicts the least recently used family beyond the budget", async () => {
    const { cache, storage, load } = await openCache({
      budget: 25 * KB,
    });

    await load("google:a");
    await load("google:b");
    await load("google:a");
    await load("google:c");

    expect(cache.has("google:a")).toBe(true);
    expect(cache.has("google:b")).toBe(false);
    expect(cache.has("google:c")).toBe(true);

    expect([...storage.families.keys()]).toEqual(["google:a", "google:c"]);
    expect(storage.files.size).toBe(2);
  });

  it("keeps the families the user holds on to, outside the budget", async () => {
    const { cache, load } = await openCache({
      budget: 15 * KB,
      kept: new Set(["google:rated", "google:listed"]),
    });

    await load("google:rated");
    await load("google:listed");
    await load("google:a");
    await load("google:b");

    expect(cache.has("google:rated")).toBe(true);
    expect(cache.has("google:listed")).toBe(true);
    expect(cache.has("google:a")).toBe(false);
    expect(cache.has("google:b")).toBe(true);

    expect(cache.usage()).toEqual({
      kept: { families: 2, bytes: 2 * FILE },
      rest: { families: 1, bytes: FILE },
      budget: 15 * KB,
    });
  });

  it("evicts a family once the user lets go of it", async () => {
    const { cache, load, kept } = await openCache({
      budget: 15 * KB,
      kept: new Set(["google:a"]),
    });

    await load("google:a");
    await load("google:b");

    kept.delete("google:a");
    await cache.trim();

    expect(cache.has("google:a")).toBe(false);
    expect(cache.has("google:b")).toBe(true);
  });

  it("doesn't evict a family that is in use", async () => {
    const { cache, load, held } = await openCache({
      budget: 25 * KB,
      held: new Set(["google:a"]),
    });

    await load("google:a");
    await load("google:b");
    await load("google:c");

    // On A in Compare all along, though the least recently loaded
    expect(cache.has("google:a")).toBe(true);
    expect(cache.has("google:b")).toBe(false);
    expect(cache.has("google:c")).toBe(true);

    held.delete("google:a");
    await load("google:d");

    expect(cache.has("google:a")).toBe(false);
    expect(cache.has("google:c")).toBe(true);
  });

  it("clears the evictable families, or everything", async () => {
    const { cache, storage, load } = await openCache({
      kept: new Set(["google:rated"]),
    });

    await load("google:rated");
    await load("google:a");
    await load("google:b");

    await cache.clear();

    expect(cache.has("google:rated")).toBe(true);
    expect(cache.usage().rest).toEqual({ families: 0, bytes: 0 });
    expect([...storage.families.keys()]).toEqual(["google:rated"]);

    await cache.clear(true);

    expect(cache.usage().kept).toEqual({ families: 0, bytes: 0 });
    expect(storage.families.size).toBe(0);
    expect(storage.files.size).toBe(0);
  });

  it("stores a face the page ended up needing", async () => {
    const storage = new FakeCacheStorage();
    const { cache, load } = await openCache({ storage });
    const cyrillic = "https://fonts.test/google:lato-cyrillic.woff2";

    await load("google:lato");

    expect((await cache.add("google:lato", cyrillic)).byteLength).toBe(FILE);
    expect(cache.usage().rest.bytes).toBe(2 * FILE);

    // Next session, both files come from the storage
    const later = await openCache({ storage });
    const files = await later.load("google:lato");

    expect(files.map(({ bytes }) => bytes?.byteLength)).toEqual([FILE, FILE]);
    expect(later.net.requests).toEqual([]);
  });

  it("ignores a late file of a family it has dropped", async () => {
    const { cache, storage, load } = await openCache();

    await load("google:lato");
    await cache.clear();
    await cache.add(
      "google:lato",
      "https://fonts.test/google:lato-cyrillic.woff2",
    );

    expect(cache.has("google:lato")).toBe(false);
    expect(storage.files.size).toBe(0);
  });

  it("tells subscribers when its contents change", async () => {
    const { cache, load } = await openCache();

    let changes = 0;
    cache.subscribe(() => changes++);

    await load("google:lato");
    await load("google:lato");
    expect(changes).toBe(1);

    await cache.clear();
    expect(changes).toBe(2);
  });

  it("fetches a family again when a stored file is missing", async () => {
    const { cache, storage, net, load } = await openCache();

    await load("google:lato");
    storage.files.clear();

    const files = await load("google:lato");

    expect(net.requests).toHaveLength(2);
    expect(files[0].bytes?.byteLength).toBe(FILE);
    expect(storage.files.size).toBe(1);
    expect(cache.has("google:lato")).toBe(true);
  });

  it("works without a storage, or with one that fails", async () => {
    const broken = new FakeCacheStorage();
    broken.broken = true;

    for (const storage of [null, broken]) {
      const { cache, load, net } = await openCache({ storage });

      const files = await load("google:lato");
      await load("google:lato");

      expect(files[0].bytes?.byteLength).toBe(FILE);
      expect(cache.has("google:lato")).toBe(false);
      expect(net.requests).toHaveLength(2);

      await expect(cache.clear(true)).resolves.toBeUndefined();
    }
  });
});
