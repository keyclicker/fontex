import { describe, expect, it, vi } from "vitest";

import {
  Catalog,
  type Family,
  FontCache,
  FontDb,
  FontMemory,
  RATINGS,
  SystemSource,
  UNCLASSED,
  UNKNOWN,
  UserData,
  UserSource,
} from "../src/catalog";
import { Fonts } from "../src/fonts/fonts.svelte";
import {
  InspectStore,
  loadInspectState,
} from "../src/inspect/inspect.svelte";
import {
  CLASS_GROUPS,
  LibraryStore,
  ratingRange,
  ratingRule,
  ratingStars,
  UNRATED,
} from "../src/library/library.svelte";
import { dbSnapshot, FakeSource, family } from "./catalog/fixtures";

const WGHT = { tag: "wght", min: 100, default: 400, max: 900 };

/** Let the loads behind a slot press run out. */
const settle = (): Promise<void> => new Promise((done) => setTimeout(done));

const GOOGLE = [
  family("google", "Lato", {
    popularity: 9,
    weights: [100, 300, 400, 700, 900],
    italics: [100, 300, 400, 700, 900],
    subsets: ["latin", "latin-ext"],
  }),
  family("google", "Lora", {
    axes: [WGHT],
    popularity: 3,
    italics: [400],
    subsets: ["cyrillic", "cyrillic-ext", "latin"],
  }),
  family("google", "Roboto Mono", {
    axes: [WGHT],
    subsets: ["cyrillic", "greek", "latin"],
  }),
];

const SYSTEM = [family("system", "Ubuntu", { axes: [WGHT] })];

const DB = new FontDb(
  dbSnapshot([
    { n: "Lato", c: "humanist-sans" },
    { n: "Lora", c: "didone" },
    { n: "Roboto Mono", c: "slab", s: "typewriter", m: 1 },
    { n: "Ubuntu" },
  ]),
);

const noStorage = { read: async () => null, write: async () => {} };

/** The layers of a Library: none, as if every one was taken away. */
function emptyLayers(fonts: Fonts): InspectStore {
  const layers = new InspectStore(fonts, null, () => null);
  for (const { id } of [...layers.layers]) layers.removeLayer(id);

  return layers;
}

/** The Library over the fixture families, with nothing saved. */
async function openLibrary() {
  const userData = await UserData.open(noStorage);
  const catalog = new Catalog(
    [new FakeSource("google", GOOGLE), new FakeSource("system", SYSTEM)],
    userData,
    DB,
  );

  const memory = new FontMemory();
  const fonts = new Fonts({
    catalog,
    userData,
    system: new SystemSource({ permission: async () => "prompt" }),
    user: new UserSource(),
    cache: new FontCache(),
    memory,
  });
  await catalog.refresh();

  const layers = emptyLayers(fonts);

  return {
    store: new LibraryStore(fonts, layers),
    layers,
    fonts,
    userData,
    memory,
  };
}

const names = (families: Family[]): string[] =>
  families.map((found) => found.name);

/** A Library listed A to Z: a test that isn't about the order. */
async function openByName() {
  const library = await openLibrary();
  library.store.setSort("name");

  return library;
}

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
  it("starts on every font, the most used first, unranked last", async () => {
    const { store } = await openLibrary();

    expect(store.state.sort).toBe("popularity");
    expect(names(store.results)).toEqual([
      "Lora",
      "Lato",
      "Roboto Mono",
      "Ubuntu",
    ]);
    expect(store.filtered).toBe(false);
  });

  it("narrows to a source, a rating or a list", async () => {
    const { store, userData } = await openLibrary();

    store.setFilter("sources", ["system"]);
    expect(names(store.results)).toEqual(["Ubuntu"]);
    store.setFilter("sources", undefined);

    userData.setRating("google:lora", 4);
    store.setFilter("rating", { min: 4, max: 5 });
    expect(names(store.results)).toEqual(["Lora"]);

    store.setFilter("rating", { min: 0, max: 0 });
    expect(names(store.results)).toEqual(["Lato", "Roboto Mono", "Ubuntu"]);
    store.setFilter("rating", undefined);

    const list = userData.createList("Code");
    userData.addToList(list.id, "google:roboto-mono");
    store.setFilter("list", list.id);
    expect(names(store.results)).toEqual(["Roboto Mono"]);
  });

  it("filters by search, class and variable only", async () => {
    const { store } = await openLibrary();

    store.setText("lo");
    expect(names(store.results)).toEqual(["Lora"]);

    store.setText("");
    store.setFilter("classes", ["slab"]);
    expect(names(store.results)).toEqual(["Roboto Mono"]);

    store.setFilter("classes", []);
    store.setFilter("variable", true);
    expect(names(store.results)).toEqual(["Lora", "Roboto Mono", "Ubuntu"]);
    expect(store.filtered).toBe(true);

    store.clearFilters();
    expect(store.results).toHaveLength(4);
    expect(store.state.filters).toEqual({});
  });

  it("combines a source, a rating and every kind of filter", async () => {
    const { store, userData } = await openByName();

    userData.setRating("google:lato", 3);
    userData.setRating("google:lora", 5);
    userData.setRating("google:roboto-mono", 4);
    userData.setRating("system:ubuntu", 5);

    store.setFilter("sources", ["google"]);
    store.setFilter("rating", { min: 3, max: 5 });
    expect(names(store.results)).toEqual(["Lato", "Lora", "Roboto Mono"]);

    store.setFilter("scripts", ["cyrillic"]);
    expect(names(store.results)).toEqual(["Lora", "Roboto Mono"]);

    store.setFilter("italic", true);
    expect(names(store.results)).toEqual(["Lora"]);

    store.setFilter("classes", ["humanist-sans", "slab"]);
    expect(store.results).toEqual([]);

    store.setFilter("classes", ["humanist-sans", "didone"]);
    expect(names(store.results)).toEqual(["Lora"]);
  });

  it("asks a static family for real weights, a variable one for range", async () => {
    const { store } = await openByName();

    store.setFilter("sources", ["google"]);

    // A real thin and a real black: Lato's faces, the axes' ranges
    store.setFilter("weights", { lightest: 100, boldest: 900 });
    expect(names(store.results)).toEqual(["Lato", "Lora", "Roboto Mono"]);

    store.setFilter("weights", { count: 6 });
    expect(names(store.results)).toEqual(["Lora", "Roboto Mono"]);

    store.setFilter("weights", {});
    expect(store.state.filters.weights).toBeUndefined();
  });

  it("leaves out the families whose source doesn't say", async () => {
    const { store } = await openByName();

    store.setFilter("scripts", ["latin"]);
    expect(names(store.results)).toEqual(["Lato", "Lora", "Roboto Mono"]);

    // Ubuntu, a system font, lists no scripts: counted apart
    expect(store.facets.counts.scripts.get(UNKNOWN)).toBe(1);
  });

  it("counts what each choice would show, the rest as they are", async () => {
    const { store } = await openLibrary();

    store.setFilter("sources", ["google"]);
    store.setFilter("scripts", ["cyrillic"]);

    const { total, counts } = store.facets;

    expect(total).toBe(2);

    // Sources ignore the source filter, not the scripts
    expect(counts.sources.get("google")).toBe(2);
    expect(counts.sources.get("system")).toBeUndefined();

    // Scripts ignore the script filter, not the source
    expect(counts.scripts.get("latin")).toBe(3);
    expect(counts.scripts.get("greek")).toBe(1);
    expect(counts.scripts.has("cyrillic-ext")).toBe(false);

    // Everything else counts within the result
    expect(counts.classes.get("didone")).toBe(1);
    expect(counts.italic.get("italic")).toBe(1);
  });

  it("counts classes with the other filters, not with its own", async () => {
    const { store } = await openLibrary();
    const counts = (): Record<string, number> =>
      Object.fromEntries(store.facets.counts.classes);

    const every = {
      "humanist-sans": 1,
      didone: 1,
      slab: 1,
      [UNKNOWN]: 1,
    };
    expect(counts()).toEqual(every);

    // A pick leaves the choices beside it as they were
    store.setFilter("classes", ["didone"]);
    expect(counts()).toEqual(every);

    store.setFilter("scripts", ["cyrillic"]);
    expect(counts()).toEqual({ didone: 1, slab: 1 });
  });

  it("names the classes picked, and drops them by their tag", async () => {
    const { store } = await openLibrary();

    store.setFilter("classes", ["slab", "didone", UNKNOWN]);

    expect(names(store.results)).toEqual(["Lora", "Roboto Mono", "Ubuntu"]);
    expect(store.narrowing).toEqual([
      { id: "classes", label: "Slab serif, Didone, Unclassified" },
    ]);

    store.dropNarrowing("classes");
    expect(store.state.filters).toEqual({});
  });

  it("names the fonts without a class by what is known of them", async () => {
    const { store } = await openLibrary();

    store.setFilter("classes", Object.values(UNCLASSED));

    expect(store.summarize("classes")).toBe(
      "Other serif, Other sans, Display",
    );
  });

  it("offers every choice of the class filter in one group", async () => {
    const { fonts } = await openLibrary();

    for (const { id, branch } of fonts.classes) {
      expect(CLASS_GROUPS.filter(({ has }) => has(branch)), id).toHaveLength(1);
    }

    const rest = CLASS_GROUPS.flatMap((group) => group.rest);
    const values = rest.map(({ value }) => value);

    expect(values).toEqual([...Object.values(UNCLASSED), UNKNOWN]);
  });

  it("filters by monospace, named in the results header", async () => {
    const { store } = await openLibrary();

    store.setFilter("monospace", true);
    expect(names(store.results)).toEqual(["Roboto Mono"]);
    expect(store.narrowing).toEqual([{ id: "monospace", label: "Monospace" }]);

    store.setFilter("monospace", false);
    expect(names(store.results)).toEqual(["Lora", "Lato", "Ubuntu"]);
    expect(store.summarize("monospace")).toBe("Not monospace");

    store.dropNarrowing("monospace");
    expect(store.filtered).toBe(false);
  });

  it("sorts by name", async () => {
    const { store } = await openLibrary();

    store.setSort("name");

    expect(names(store.results)).toEqual([
      "Lato",
      "Lora",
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

  it("reads a rating filter back as the rule and stars that made it", () => {
    for (const rule of ["min", "max", "exact"] as const) {
      for (const stars of RATINGS) {
        const range = ratingRange(rule, stars);
        const read = ratingRule(range);

        // Two rules can give one range: the reading must give it again
        expect(read, `${rule} ${stars}`).toBeDefined();
        expect(ratingRange(read!, ratingStars(range, read!))).toEqual(range);

        expect(range.min, "no rule shows unrated fonts").toBeGreaterThan(0);
      }
    }

    expect(ratingRule(UNRATED)).toBeUndefined();
  });

  it("names a rating filter by its sign and stars", async () => {
    const { store } = await openLibrary();
    const label = (): string | undefined =>
      store.narrowing.find(({ id }) => id === "rating")?.label;

    store.setFilter("rating", ratingRange("min", 4));
    expect(label()).toBe("★ ≥ 4");

    store.setFilter("rating", ratingRange("max", 2));
    expect(label()).toBe("★ ≤ 2");

    store.setFilter("rating", ratingRange("exact", 3));
    expect(label()).toBe("★ = 3");

    store.setFilter("rating", UNRATED);
    expect(label()).toBe("Unrated");
  });

  it("rates a family, and clears the rating with 0", async () => {
    const { store, userData } = await openLibrary();

    store.rate("google:lato", 3);
    expect(userData.rating("google:lato")).toBe(3);

    store.rate("google:lato", 0);
    expect(userData.rating("google:lato")).toBe(0);
  });

  it("selects the next row when a rating takes its row away", async () => {
    const { store } = await openByName();
    const selected = (): string | undefined => store.selected?.name;

    store.setFilter("rating", { min: 0, max: 0 });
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
    const { store } = await openByName();

    store.step(1);
    store.rate("google:lato", 5);
    expect(store.selected?.name).toBe("Lato");

    // Sorted by rating it moves, and the selection goes with it
    store.setSort("rating");
    store.rate("google:lato", 0);
    store.rate("google:lora", 3);
    expect(store.selected?.name).toBe("Lato");
  });

  it("drops the list filter when its list is deleted", async () => {
    const { store, userData } = await openLibrary();

    const list = userData.createList("Code");
    store.setFilter("sources", ["google"]);
    store.setFilter("list", list.id);
    store.deleteList(list.id);

    expect(store.state.filters).toEqual({ sources: ["google"] });
    expect(userData.lists()).toEqual([]);
  });

  it("steps the selection through the list, stopping at its ends", async () => {
    const { store } = await openByName();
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

  it("keeps the preview weight on the hundreds, in range", async () => {
    const { store } = await openLibrary();
    const weight = (): number => store.state.previewStyle.weight;

    store.setPreviewWeight(640);
    expect(weight()).toBe(600);

    store.setPreviewWeight(1200);
    expect(weight()).toBe(900);

    store.setPreviewWeight(0);
    expect(weight()).toBe(100);
  });

  it("holds the rows' fetches while the preview style changes", async () => {
    vi.useFakeTimers();

    try {
      const { store } = await openLibrary();

      store.setPreviewItalic(true);
      store.setPreviewWeight(700);
      expect(store.settling).toBe(true);

      vi.advanceTimersByTime(1000);
      expect(store.settling).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("Layer slots", () => {
  /** The families on the layers, by name, in list order. */
  const onLayers = (layers: InspectStore, fonts: Fonts): string[] =>
    layers.layers.map((layer) => fonts.catalog.get(layer.fontId)!.name);

  it("are the layers: a press adds, replaces or takes one away", async () => {
    const { store, fonts } = await openLibrary();
    const { layers } = store;

    layers.pressSlot(0, "google:lato");
    await settle();
    layers.pressSlot(1, "google:lora");
    await settle();
    expect(onLayers(layers, fonts)).toEqual(["Lato", "Lora"]);

    layers.pressSlot(0, "system:ubuntu");
    await settle();
    expect(onLayers(layers, fonts)).toEqual(["Ubuntu", "Lora"]);

    layers.pressSlot(1, "google:lora");
    expect(onLayers(layers, fonts)).toEqual(["Ubuntu"]);
  });

  it("keep their families on top of the list, once each", async () => {
    const { store } = await openLibrary();
    const strip = (): string[] => store.onLayers.map(({ name }) => name);

    expect(strip()).toEqual([]);

    store.layers.pressSlot(0, "google:lora");
    await settle();
    store.layers.pressSlot(1, "google:lato");
    await settle();
    store.layers.pressSlot(2, "google:lora");
    await settle();

    // In layer order; a family on two layers has one row
    expect(strip()).toEqual(["Lora", "Lato"]);

    // Whatever the list is narrowed to
    store.setText("no such font");
    expect(strip()).toEqual(["Lora", "Lato"]);

    store.layers.clearLayers();
    expect(strip()).toEqual([]);
  });

  it("hold their fonts in memory, shown or not", async () => {
    const { store, memory } = await openLibrary();

    store.layers.pressSlot(0, "google:lato");
    expect(memory.holds("google:lato")).toBe(true);

    store.layers.pressSlot(0, "google:lato");
    expect(memory.holds("google:lato")).toBe(false);
  });

  it("come back after a reload", async () => {
    const saved = new Map<string, string>();

    vi.useFakeTimers();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => saved.set(key, value),
    });

    /** The layers' families a Library opened now would show. */
    const reopened = (fonts: Fonts): string[] =>
      new LibraryStore(
        fonts,
        new InspectStore(fonts, loadInspectState(), () => null),
      ).layers.layers.map((layer) => layer.fontId);

    try {
      const { fonts, store } = await openLibrary();

      store.layers.pressSlot(0, "google:lora");
      vi.advanceTimersByTime(1000);

      expect(reopened(fonts)).toEqual(["google:lora"]);

      store.layers.pressSlot(0, "google:lora");
      vi.advanceTimersByTime(1000);

      expect(reopened(fonts)).toEqual([]);
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });
});
