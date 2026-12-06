import { describe, expect, it } from "vitest";

import {
  Catalog,
  type Family,
  FontCache,
  FontMemory,
  SystemSource,
  UserData,
  UserSource,
} from "../src/catalog";
import { Fonts } from "../src/fonts/fonts.svelte";
import { LibraryStore } from "../src/library/library.svelte";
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

  it("takes a verdict back when it is given twice", async () => {
    const { fonts, userData } = await openLibrary();

    fonts.judge("google:lato", "liked");
    expect(userData.verdict("google:lato")).toBe("liked");

    fonts.judge("google:lato", "disliked");
    expect(userData.verdict("google:lato")).toBe("disliked");

    fonts.judge("google:lato", "disliked");
    expect(userData.verdict("google:lato")).toBeUndefined();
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

  it("narrows to a source, a verdict or a list", async () => {
    const { store, userData } = await openLibrary();

    store.setScope({ kind: "source", id: "system" });
    expect(names(store.results)).toEqual(["Ubuntu"]);

    userData.setVerdict("google:lora", "liked");
    store.setScope({ kind: "verdict", verdict: "liked" });
    expect(names(store.results)).toEqual(["Lora"]);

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
