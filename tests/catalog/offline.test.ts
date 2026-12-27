import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  type CatalogStorage,
  type DocumentStorage,
  openCatalog,
} from "../../src/catalog";
import { FakeCacheStorage, fakePage } from "./fixtures";

/** Holds one document, like a key of `localStorage`. */
function fakeDocument(): DocumentStorage {
  let stored: string | null = null;

  return {
    read: async () => stored,
    write: async (document) => void (stored = document),
  };
}

/** Let the loads behind a change of user data run out. */
const settle = (): Promise<void> => new Promise((done) => setTimeout(done, 20));

describe("openCatalog, offline", () => {
  let online: boolean;
  let requests: string[];

  beforeEach(() => {
    online = true;
    requests = [];

    fakePage();

    // The CSS API and the font files behind it
    vi.stubGlobal("fetch", async (url: string) => {
      requests.push(url);
      if (!online) throw new TypeError("Failed to fetch");

      if (!url.startsWith("https://fonts.googleapis.com/")) {
        return new Response(new ArrayBuffer(1000));
      }

      const name = new URL(url).searchParams.get("family")!.split(":")[0];

      return new Response(
        `@font-face { font-family: '${name}'; font-weight: 400; ` +
          `src: url(https://fonts.test/${name}.woff2); }`,
      );
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  /** One storage, as many sessions over it as the test opens. */
  function sessions() {
    const storage: CatalogStorage = {
      userData: fakeDocument(),
      systemListing: fakeDocument(),
      fonts: new FakeCacheStorage(),
      notes: new FakeCacheStorage(),
    };

    return async () => {
      const opened = await openCatalog(storage);
      await opened.catalog.refresh();

      return opened;
    };
  }

  it("stores a family the moment it gets three stars or more", async () => {
    const { cache, userData } = await sessions()();

    userData.setRating("google:lato", 3);
    await settle();

    expect(cache.has("google:lato")).toBe(true);
    expect(cache.usage().kept).toEqual({ families: 1, bytes: 1000 });

    // Neither a low rating nor a note is a reason to fetch anything
    requests = [];
    userData.setRating("google:abel", 2);
    userData.setNote("google:abel", "Maybe for captions");
    await settle();

    expect(requests).toEqual([]);
    expect(cache.has("google:abel")).toBe(false);
  });

  it("moves a family under the budget once its rating drops", async () => {
    const { cache, userData } = await sessions()();

    userData.setRating("google:lato", 5);
    await settle();

    userData.setRating("google:lato", 2);

    expect(cache.usage().kept.families).toBe(0);
    expect(cache.usage().rest.families).toBe(1);
  });

  it("loads a high-rated family later, with the network off", async () => {
    const open = sessions();

    const first = await open();
    first.userData.setRating("google:lato", 4);
    await settle();
    await first.userData.saved();

    online = false;
    requests = [];

    const { catalog } = await open();
    const lato = await catalog.load("google:lato");

    expect(lato.family).toBe("fontex-google-lato");
    expect(requests).toEqual([]);

    // One that was never stored still needs the network
    await expect(catalog.load("google:abel")).rejects.toThrow();
  });

  it("moves a family under the budget once it is no longer kept", async () => {
    const { cache, userData } = await sessions()();
    const list = userData.createList("Body text");

    userData.addToList(list.id, "google:lato");
    await settle();

    expect(cache.usage().kept.families).toBe(1);

    userData.removeFromList(list.id, "google:lato");

    expect(cache.usage().kept.families).toBe(0);
    expect(cache.usage().rest.families).toBe(1);
  });

  it("clears stored fonts, leaving ratings, notes and lists", async () => {
    const open = sessions();
    const { cache, userData } = await open();
    const list = userData.createList("Body text");

    userData.setRating("google:lato", 4);
    userData.setNote("google:lato", "Warm");
    userData.addToList(list.id, "google:abel");
    await settle();

    await cache.clear(true);
    await userData.saved();

    const later = await open();

    expect(later.cache.usage().kept.families).toBe(0);
    expect(later.userData.rating("google:lato")).toBe(4);
    expect(later.userData.note("google:lato")).toBe("Warm");
    expect(later.userData.lists()[0].fonts).toEqual(["google:abel"]);
  });
});
