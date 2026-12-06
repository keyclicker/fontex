import { describe, expect, it } from "vitest";

import {
  Catalog,
  type Family,
  FontCache,
  FontMemory,
  RATINGS,
  SystemSource,
  UserData,
  UserSource,
} from "../src/catalog";
import { Fonts } from "../src/fonts/fonts.svelte";
import { LibraryStore, RATING_SCOPES } from "../src/library/library.svelte";
import { FakeSource, family } from "./catalog/fixtures";

const WGHT = { tag: "wght", min: 100, default: 400, max: 900 };

const GOOGLE = [
  family("google", "Lato", { category: "sans", popularity: 9 }),
  family("google", "Lora", { category: "serif", axes: [WGHT], popularity: 3 }),
  family("google", "Roboto Mono", { category: "mono", axes: [WGHT] }),
];

const SYSTEM = [family("system", "Ubuntu", { axes: [WGHT] })];

const noStorage = { read: async () => null, write: async () => {} };

/** The Library over the fixture families, with nothing saved. */
async function openLibrary() {
  const userData = await UserData.open(noStorage);
  const catalog = new Catalog(
    [new FakeSource("google", GOOGLE), new FakeSource("system", SYSTEM)],
    userData,
  );

  const fonts = new Fonts({
    catalog,
    userData,
    system: new SystemSource({ permission: async () => "prompt" }),
    user: new UserSource(),
    cache: new FontCache(),
    memory: new FontMemory(),
  });
  await catalog.refresh();

  return { store: new LibraryStore(fonts), fonts, userData };
}

const names = (families: Family[]): string[] =>
  families.map((found) => found.name);

describe("Fonts", () => {
  it("counts what each source lists", async () => {
    const { fonts } = await openLibrary();

    expect(fonts.sources.map(({ id, count }) => [id, count])).toEqual([
      ["google", 3],
      ["system", 1],
    ]);
  });

  it("keeps the families used last, newest first, each once", async () => {
    const { fonts } = await openLibrary();

    fonts.touch("google:lato");
    fonts.touch("system:ubuntu");
    fonts.touch("google:lato");

    expect(names(fonts.recent)).toEqual(["Lato", "Ubuntu"]);
  });

  it("hands out lists as copies that show a change", async () => {
    const { fonts, userData } = await openLibrary();

    const { id } = userData.createList("Body text");
    const [before] = fonts.lists;

    userData.renameList(id, "Captions");
    const [after] = fonts.lists;

    expect(before.name).toBe("Body text");
    expect(after.name).toBe("Captions");
  });
});

describe("LibraryStore", () => {
  it("starts on every font, by name", async () => {
    const { store } = await openLibrary();

    expect(names(store.results)).toEqual([
      "Lato",
      "Lora",
      "Roboto Mono",
      "Ubuntu",
    ]);
    expect(store.filtered).toBe(false);
  });

  it("narrows to a source, a rating or a list", async () => {
    const { store, userData } = await openLibrary();

    store.setScope({ kind: "source", id: "system" });
    expect(names(store.results)).toEqual(["Ubuntu"]);

    userData.setRating("google:lora", 4);
    store.setScope({ kind: "rating", range: { min: 4, max: 5 } });
    expect(names(store.results)).toEqual(["Lora"]);

    store.setScope({ kind: "rating", range: { min: 0, max: 0 } });
    expect(names(store.results)).toEqual(["Lato", "Roboto Mono", "Ubuntu"]);

    const list = userData.createList("Code");
    userData.addToList(list.id, "google:roboto-mono");
    store.setScope({ kind: "list", id: list.id });
    expect(names(store.results)).toEqual(["Roboto Mono"]);
  });

  it("filters by search, category and variable only", async () => {
    const { store } = await openLibrary();

    store.setText("lo");
    expect(names(store.results)).toEqual(["Lora"]);

    store.setText("");
    store.setCategory("mono");
    expect(names(store.results)).toEqual(["Roboto Mono"]);

    store.setCategory("all");
    store.setVariableOnly(true);
    expect(names(store.results)).toEqual(["Lora", "Roboto Mono", "Ubuntu"]);
    expect(store.filtered).toBe(true);

    store.clearFilters();
    expect(store.results).toHaveLength(4);
  });

  it("sorts by popularity, unranked families last", async () => {
    const { store } = await openLibrary();

    store.setSort("popularity");

    expect(names(store.results)).toEqual([
      "Lora",
      "Lato",
      "Roboto Mono",
      "Ubuntu",
    ]);
  });

  it("sorts by rating, most stars first", async () => {
    const { store, userData } = await openLibrary();

    userData.setRating("system:ubuntu", 5);
    userData.setRating("google:lora", 2);
    store.setSort("rating");

    expect(names(store.results)).toEqual([
      "Ubuntu",
      "Lora",
      "Lato",
      "Roboto Mono",
    ]);
  });

  it("offers rating scopes that leave no rating out", () => {
    for (const rating of [0, ...RATINGS]) {
      const scopes = RATING_SCOPES.filter(
        ({ range }) => rating >= range.min && rating <= range.max,
      );

      expect(scopes.length, `${rating} stars`).toBeGreaterThan(0);
    }
  });

  it("rates a family, and clears the rating with 0", async () => {
    const { store, userData } = await openLibrary();

    store.rate("google:lato", 3);
    expect(userData.rating("google:lato")).toBe(3);

    store.rate("google:lato", 0);
    expect(userData.rating("google:lato")).toBe(0);
  });

  it("selects the next row when a rating takes its row away", async () => {
    const { store } = await openLibrary();
    const selected = (): string | undefined => store.selected?.name;

    store.setScope({ kind: "rating", range: { min: 0, max: 0 } });
    store.step(1);
    expect(selected()).toBe("Lato");

    // Rated, Lato leaves the unrated fonts: Lora took its row
    store.rate("google:lato", 4);
    expect(selected()).toBe("Lora");

    store.step(Infinity);
    store.rate("system:ubuntu", 1);
    expect(selected()).toBe("Roboto Mono");

    store.rate("google:lora", 5);
    expect(selected()).toBe("Roboto Mono");

    // The last one out leaves the selection where it was
    store.rate("google:roboto-mono", 2);
    expect(store.results).toEqual([]);
    expect(selected()).toBe("Roboto Mono");
  });

  it("keeps the selection on a rated family that stays", async () => {
    const { store } = await openLibrary();

    store.step(1);
    store.rate("google:lato", 5);
    expect(store.selected?.name).toBe("Lato");

    // Sorted by rating it moves, and the selection goes with it
    store.setSort("rating");
    store.rate("google:lato", 0);
    store.rate("google:lora", 3);
    expect(store.selected?.name).toBe("Lato");
  });

  it("goes back to every font when the open list is deleted", async () => {
    const { store, userData } = await openLibrary();

    const list = userData.createList("Code");
    store.setScope({ kind: "list", id: list.id });
    store.deleteList(list.id);

    expect(store.state.scope).toEqual({ kind: "all" });
    expect(userData.lists()).toEqual([]);
  });

  it("steps the selection through the list, stopping at its ends", async () => {
    const { store } = await openLibrary();
    const selected = (): string | undefined => store.selected?.name;

    // Nothing selected: either direction lands on the first row
    store.step(-1);
    expect(selected()).toBe("Lato");

    store.step(1);
    expect(selected()).toBe("Lora");

    store.step(Infinity);
    expect(selected()).toBe("Ubuntu");

    store.step(1);
    expect(selected()).toBe("Ubuntu");

    store.step(-2);
    expect(selected()).toBe("Lora");

    store.step(-Infinity);
    expect(selected()).toBe("Lato");
  });

  it("steps from the top when the selection is filtered out", async () => {
    const { store } = await openLibrary();

    store.step(Infinity);
    store.setText("lo");

    store.step(1);
    expect(store.selected?.name).toBe("Lora");

    store.setText("no such font");
    store.step(1);
    expect(store.selected?.name).toBe("Lora");
  });

  it("keeps the preview size inside its limits", async () => {
    const { store } = await openLibrary();

    store.setPreviewSize(4);
    expect(store.state.previewSize).toBe(12);

    store.setPreviewSize(40.4);
    expect(store.state.previewSize).toBe(40);
  });
});
