import { describe, expect, it } from "vitest";

import {
  Catalog,
  type Family,
  FontCache,
  FontMemory,
  REGISTRY,
  SystemSource,
  UserData,
  UserSource,
} from "../src/catalog";
import { Fonts } from "../src/fonts/fonts.svelte";
import {
  axisKey,
  DEFAULT_FONT_ID,
  type InspectMode,
  type InspectState,
  InspectStore,
  PANEL_LIMITS,
  SIZE_KEY,
  SIZE_LIMITS,
  LAYER_LIMIT,
} from "../src/inspect/inspect.svelte";
import { FakeSource, family, feature, fontInfo } from "./catalog/fixtures";

const WGHT = axisKey("wght");

// Where a fresh store keeps its two layers
const LAYER_INDEX = { a: 0, b: 1 } as const;
const OPSZ = axisKey("opsz");

// ---------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------

const INTER = family("registry", "Inter", {
  axes: [
    { tag: "opsz", min: 14, default: 14, max: 32 },
    { tag: "wght", min: 100, default: 400, max: 900 },
  ],
});

const LITERATA = family("registry", "Literata", {
  axes: [
    { tag: "opsz", min: 7, default: 12, max: 72 },
    { tag: "wght", min: 200, default: 400, max: 900 },
  ],
});

// Static: three uprights, italic only at 400
const LATO = family("google", "Lato", {
  weights: [300, 400, 700],
  italics: [400],
});

const BROKEN = family("google", "Broken");

/** The mode on screen of each store, as the shell holds it in the app. */
const screens = new WeakMap<InspectStore, { mode: InspectMode | null }>();

/** Show a store in a mode, or in none for `null`. */
function show(store: InspectStore, mode: InspectMode | null): void {
  screens.get(store)!.mode = mode;
}

/** A source whose loads wait until the test lets them through. */
class GatedSource extends FakeSource {
  private open = (): void => {};
  private readonly gate = new Promise<void>((done) => (this.open = done));

  release(): void {
    this.open();
  }

  override async load(found: Family) {
    await this.gate;
    if (found.id === BROKEN.id) throw new Error("HTTP 404");

    return super.load(found);
  }
}

const noStorage = { read: async () => null, write: async () => {} };

/**
 * A store over the fixture families, with `saved` as its past, shown
 * in Specimen. The default font is in once it returns; Google's wait
 * for `release()`.
 */
async function openStore(
  saved: InspectState | null = null,
  registry = new FakeSource("registry", [INTER, LITERATA]),
) {
  const google = new GatedSource("google", [LATO, BROKEN]);
  const userData = await UserData.open(noStorage);
  const memory = new FontMemory();

  const fonts = new Fonts({
    catalog: new Catalog([registry, google], userData),
    userData,
    system: new SystemSource({ permission: async () => "prompt" }),
    user: new UserSource(),
    cache: new FontCache(),
    memory,
  });

  const screen = { mode: "font" as InspectMode | null };
  const store = new InspectStore(fonts, saved, () => screen.mode);
  screens.set(store, screen);
  await settle();

  return { store, google, registry, memory };
}

/** Let the promise chains behind a read of font information run out. */
const settle = (): Promise<void> => new Promise((done) => setTimeout(done));

/** A fresh store, with every font loading at once. */
async function freshStore(): Promise<InspectStore> {
  const { store, google } = await openStore();
  google.release();

  return store;
}

/** The state a session leaves behind after `change`. */
async function savedAfter(
  change: (store: InspectStore) => Promise<void> | void,
): Promise<InspectState> {
  const store = await freshStore();
  await change(store);

  return JSON.parse(JSON.stringify(store.state));
}

// ---------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------

describe("InspectStore", () => {
  it("starts on a curated family", () => {
    const curated = REGISTRY.map((entry) => `registry:${entry.slug}`);

    expect(curated).toContain(DEFAULT_FONT_ID);
  });

  it("starts with two layers of the default font at its defaults", async () => {
    const store = await freshStore();

    expect(store.layers.map((layer) => layer.id)).toEqual([1, 2]);
    expect(store.selected).toBe(1);

    for (const layer of store.layers) {
      expect(layer.fontId).toBe(DEFAULT_FONT_ID);
      expect(layer.axes).toEqual({ opsz: 14, wght: 400 });
      expect(layer.visible).toBe(true);
    }
  });

  it("writes a linked knob to every layer", async () => {
    const store = await freshStore();

    store.setAxis(1, "wght", 650);
    store.setSize(2, 40);

    expect(store.layer(1)!.axes.wght).toBe(650);
    expect(store.layer(2)!.axes.wght).toBe(650);
    expect(store.layer(1)!.size).toBe(40);
  });

  it("writes an unlinked knob to one variant", async () => {
    const store = await freshStore();

    store.setLinked(WGHT, false);
    store.setAxis(2, "wght", 650);

    expect(store.layer(1)!.axes.wght).toBe(400);
    expect(store.layer(2)!.axes.wght).toBe(650);
  });

  it("copies the selected layer onto the others when linked", async () => {
    const store = await freshStore();

    store.setLinked(SIZE_KEY, false);
    store.setSize(2, 96);
    store.setLinked(SIZE_KEY, true);

    expect(store.layer(2)!.size).toBe(store.layer(1)!.size);
  });

  it("keeps values inside the knob's range", async () => {
    const store = await freshStore();

    store.setAxis(1, "wght", 5000);
    store.setSize(1, 0);

    expect(store.layer(1)!.axes.wght).toBe(900);
    expect(store.layer(1)!.size).toBe(SIZE_LIMITS.min);
  });

  it("clamps a linked axis to each layer's own font", async () => {
    const store = await freshStore();

    await store.pickFont(2, LITERATA.id);
    store.setAxis(1, "wght", 100);

    // Inter goes down to 100, Literata stops at 200
    expect(store.layer(1)!.axes.wght).toBe(100);
    expect(store.layer(2)!.axes.wght).toBe(200);
  });

  it("refits the axes when the font changes", async () => {
    const store = await freshStore();

    store.setAxis(1, "opsz", 14);
    await store.pickFont(1, LITERATA.id);

    // Literata's `opsz` runs 7 to 72: 14 survives
    expect(store.layer(1)!.axes).toEqual({ opsz: 14, wght: 400 });
  });

  it("puts a picked font on its layer alone", async () => {
    const store = await freshStore();

    await store.pickFont(1, LITERATA.id);

    expect(store.layer(1)!.fontId).toBe(LITERATA.id);
    expect(store.layer(2)!.fontId).toBe(DEFAULT_FONT_ID);
  });

  it("derives auto optical size from the font size", async () => {
    const store = await freshStore();

    // A starts on auto, B on the axis default
    expect(store.usesAutoOpsz(1)).toBe(true);
    expect(store.usesAutoOpsz(2)).toBe(false);

    store.setSize(1, 20);
    expect(store.axisValue(1, "opsz")).toBe(20);

    store.setSize(1, 200);
    expect(store.axisValue(1, "opsz")).toBe(32);
  });

  it("links auto optical size along with the axis", async () => {
    const store = await freshStore();

    store.setLinked(OPSZ, true);
    expect(store.usesAutoOpsz(2)).toBe(true);

    store.setAutoOpsz(1, false);
    expect(store.usesAutoOpsz(2)).toBe(false);
  });

  it("lists the axes of the fonts on screen", async () => {
    const store = await freshStore();

    expect(store.visible).toEqual([1]);
    expect(store.axisTags).toEqual(["opsz", "wght"]);

    show(store, "compare");
    store.setCompare("overlay");
    store.setOverlay("difference");

    expect(store.visible).toEqual([1, 2]);
    expect(store.layout).toBe("difference");
  });

  it("draws the top two visible layers in Difference", async () => {
    const store = await freshStore();
    await store.addLayer(LITERATA.id);

    show(store, "compare");
    expect(store.drawn).toEqual([1, 2, 3]);

    store.setCompare("overlay");
    store.setOverlay("difference");
    expect(store.drawn).toEqual([1, 2]);

    store.setVisible(1, false);
    expect(store.drawn).toEqual([2, 3]);
  });

  it("rounds and clamps the panel width", async () => {
    const store = await freshStore();

    store.setPanelWidth(320.6);
    expect(store.state.panelWidth).toBe(321);

    store.setPanelWidth(10_000);
    expect(store.state.panelWidth).toBe(PANEL_LIMITS.max);
  });
});

describe("InspectStore in each mode", () => {
  it("shows the selected layer in Font, hidden or not", async () => {
    const store = await freshStore();

    expect(store.mode).toBe("font");
    expect(store.comparing).toBe(false);
    expect(store.layout).toBe("single");
    expect(store.drawn).toEqual([1]);

    store.select(2);
    store.setVisible(2, false);
    expect(store.visible).toEqual([2]);
    expect(store.drawn).toEqual([2]);
  });

  it("shows the visible layers in Compare and Characters, split", async () => {
    const store = await freshStore();

    for (const mode of ["compare", "characters"] as const) {
      show(store, mode);

      expect(store.comparing).toBe(true);
      expect(store.visible).toEqual([1, 2]);
      expect(store.layout).toBe("split");
    }
  });

  it("keeps what is selected through a change of mode", async () => {
    const store = await freshStore();

    await store.pickFont(2, LITERATA.id);
    store.setSize(1, 40);
    store.setText("Hamburgefonstiv");

    const before = JSON.stringify(store.state);

    for (const mode of ["compare", "characters", "font"] as const) {
      show(store, mode);

      expect(JSON.stringify(store.state)).toBe(before);
      expect(store.font(2)?.id).toBe(LITERATA.id);
    }
  });

  it("shows nothing while another mode is on screen", async () => {
    const store = await freshStore();
    show(store, null);

    expect(store.visible).toEqual([]);
    expect(store.axisTags).toEqual([]);

    // The layers stay claimed: they come back as they were
    expect(store.font(1)?.id).toBe(DEFAULT_FONT_ID);
  });
});

describe("InspectStore from the keyboard", () => {
  it("nudges a linked knob on every layer", async () => {
    const store = await freshStore();

    store.nudgeSize(2);
    store.nudgeAxis("wght", 10);

    for (const layer of store.layers) {
      expect(layer.size).toBe(30);
      expect(layer.axes.wght).toBe(410);
    }
  });

  it("keeps a linked knob on one value across two ranges", async () => {
    const store = await freshStore();

    // Literata's weight starts at 200, Inter's at 100
    show(store, "compare");
    await store.pickFont(2, LITERATA.id);

    store.nudgeAxis("wght", -1000);
    expect(store.layer(1)!.axes.wght).toBe(100);
    expect(store.layer(2)!.axes.wght).toBe(200);

    store.nudgeAxis("wght", 150);
    expect(store.layer(1)!.axes.wght).toBe(250);
    expect(store.layer(2)!.axes.wght).toBe(250);
  });

  it("nudges the selected layer alone once its knob is unlinked", async () => {
    const store = await freshStore();

    show(store, "compare");
    store.setLinked(SIZE_KEY, false);
    store.setSize(2, 40);
    store.select(2);

    store.nudgeSize(-10);

    expect(store.layer(1)!.size).toBe(28);
    expect(store.layer(2)!.size).toBe(30);
  });

  it("leaves the other layers alone once a knob is unlinked", async () => {
    const store = await freshStore();

    store.setLinked(WGHT, false);
    store.nudgeAxis("wght", 100);

    expect(store.layer(1)!.axes.wght).toBe(500);
    expect(store.layer(2)!.axes.wght).toBe(400);
  });

  it("stops a nudge at the end of the range", async () => {
    const store = await freshStore();

    store.nudgeSize(-1000);
    expect(store.layer(1)!.size).toBe(SIZE_LIMITS.min);

    store.nudgeAxis("wght", 1000);
    expect(store.layer(1)!.axes.wght).toBe(900);
  });

  it("nudges a static family to its next weight", async () => {
    const store = await freshStore();
    await store.pickFont(1, LATO.id);

    store.nudgeAxis("wght", 10);
    expect(store.layer(1)!.axes.wght).toBe(700);

    store.nudgeAxis("wght", 10);
    expect(store.layer(1)!.axes.wght).toBe(700);

    store.nudgeAxis("wght", -100);
    expect(store.layer(1)!.axes.wght).toBe(400);
  });
});

describe("InspectStore with a static family", () => {
  it("gives it a weight knob that snaps and an italic switch", async () => {
    const store = await freshStore();
    await store.pickFont(1, LATO.id);

    expect(store.axis(1, "wght")?.stops).toEqual([300, 400, 700]);
    expect(store.axis(1, "ital")?.stops).toEqual([0, 1]);

    store.setAxis(1, "wght", 590);
    expect(store.layer(1)!.axes.wght).toBe(700);

    store.setAxis(1, "wght", 310);
    expect(store.layer(1)!.axes.wght).toBe(300);
  });

  it("snaps the weight it arrives with", async () => {
    const store = await freshStore();

    store.setAxis(1, "wght", 650);
    await store.pickFont(1, LATO.id);

    expect(store.layer(1)!.axes).toEqual({ wght: 700, ital: 0 });
  });

  it("names the style the family lacks", async () => {
    const store = await freshStore();
    await store.pickFont(1, LATO.id);

    store.setAxis(1, "ital", 1);
    expect(store.missingStyle(1)).toBeUndefined();

    store.setAxis(1, "wght", 700);
    expect(store.missingStyle(1)).toBe("No italic at 700");

    store.setAxis(1, "ital", 0);
    expect(store.missingStyle(1)).toBeUndefined();
  });
});

describe("InspectStore loading fonts", () => {
  it("keeps the old font on screen until the new one is here", async () => {
    const { store, google } = await openStore();

    const picked = store.pickFont(1, LATO.id);

    expect(store.loadingName(1)).toBe("Lato");
    expect(store.font(1)?.id).toBe(DEFAULT_FONT_ID);

    google.release();
    await picked;

    expect(store.loadingName(1)).toBeUndefined();
    expect(store.font(1)?.id).toBe(LATO.id);
    expect(store.failure).toBeNull();
  });

  it("puts a picked font on B alone", async () => {
    const store = await freshStore();

    await store.pickFont(2, LATO.id);

    expect(store.layer(1)!.fontId).toBe(DEFAULT_FONT_ID);
    expect(store.layer(2)!.fontId).toBe(LATO.id);
  });

  it("lets the last pick win", async () => {
    const { store, google } = await openStore();

    const first = store.pickFont(1, LATO.id);
    const second = store.pickFont(1, LITERATA.id);

    google.release();
    await Promise.all([first, second]);

    expect(store.layer(1)!.fontId).toBe(LITERATA.id);
  });

  it("says so when a font can't be loaded, and stays put", async () => {
    const store = await freshStore();

    await store.pickFont(1, BROKEN.id);

    expect(store.layer(1)!.fontId).toBe(DEFAULT_FONT_ID);
    expect(store.failure).toBe("Couldn't load Broken. HTTP 404");
  });

  it("claims the fonts on its layers, and the one on its way", async () => {
    const { store, google, memory } = await openStore();
    store.removeLayer(2);

    const picked = store.pickFont(1, LATO.id);

    // Claimed before it is here: it can't be released on arrival
    expect(memory.holds(LATO.id)).toBe(true);
    expect(memory.holds(DEFAULT_FONT_ID)).toBe(true);

    google.release();
    await picked;

    expect(memory.holds(LATO.id)).toBe(true);
    expect(memory.holds(DEFAULT_FONT_ID)).toBe(false);
  });

  it("lets go of a font that left every layer", async () => {
    const { store, google, memory } = await openStore();
    google.release();

    await store.pickFont(2, LATO.id);

    expect(memory.holds(LATO.id)).toBe(true);
    expect(memory.holds(DEFAULT_FONT_ID)).toBe(true);

    await store.pickFont(2, LITERATA.id);

    expect(memory.holds(LATO.id)).toBe(false);
    expect(store.font(2)?.id).toBe(LITERATA.id);

    // Back again: loaded anew, since nothing kept it
    const loads = google.loads;
    await store.pickFont(2, LATO.id);

    expect(google.loads).toBe(loads + 1);
    expect(store.font(2)?.id).toBe(LATO.id);
  });

  it("lets go of a font whose load failed", async () => {
    const { store, google, memory } = await openStore();
    google.release();

    await store.pickFont(1, BROKEN.id);

    expect(memory.holds(BROKEN.id)).toBe(false);
  });

  it("opens a font on the selected layer", async () => {
    const store = await freshStore();

    store.select(2);
    await store.openFont(LATO.id);

    expect(store.layer(1)!.fontId).toBe(DEFAULT_FONT_ID);
    expect(store.layer(2)!.fontId).toBe(LATO.id);
  });

  it("restores saved fonts with the values they had", async () => {
    const saved = await savedAfter(async (store) => {
      await store.pickFont(1, LATO.id);
      store.setAxis(1, "wght", 700);
      store.setAxis(1, "ital", 1);
    });

    const { store, google } = await openStore(saved);

    // Not here yet: nothing stands in, the values wait
    expect(store.font(1)).toBeUndefined();
    expect(store.loadingName(1)).toBe("Lato");
    expect(store.layer(1)!.axes).toEqual({ wght: 700, ital: 1 });

    google.release();
    await store.restored;

    expect(store.font(1)?.id).toBe(LATO.id);
    expect(store.layer(1)!.axes).toEqual({ wght: 700, ital: 1 });
  });

  it("falls back to the default font when a saved one is gone", async () => {
    const saved = await savedAfter(() => {});
    saved.layers[LAYER_INDEX.a].fontId = "user:gone.ttf";

    const { store } = await openStore(saved);
    await store.restored;

    expect(store.layer(1)!.fontId).toBe(DEFAULT_FONT_ID);
    expect(store.font(1)?.id).toBe(DEFAULT_FONT_ID);
    expect(store.failure).toBe("Couldn't load gone.ttf. It is no longer in the catalog.");
  });

  it("falls back from a source that is gone, as the built-in one", async () => {
    const saved = await savedAfter(() => {});
    saved.layers[LAYER_INDEX.a].fontId = "bundled:inter";
    saved.layers[LAYER_INDEX.b].fontId = "bundled:literata";

    const { store } = await openStore(saved);
    await store.restored;

    expect(store.layer(1)!.fontId).toBe(DEFAULT_FONT_ID);
    expect(store.layer(2)!.fontId).toBe(DEFAULT_FONT_ID);
    expect(store.font(2)?.id).toBe(DEFAULT_FONT_ID);
  });

  it("shows nothing until the default font is here", async () => {
    const registry = new GatedSource("registry", [INTER, LITERATA]);
    const { store } = await openStore(null, registry);

    expect(store.font(1)).toBeUndefined();
    expect(store.loadingName(1)).toBe("Inter");
    expect(store.info(1)).toBeUndefined();
    expect(store.axisTags).toEqual([]);

    registry.release();
    await store.restored;

    expect(store.font(1)?.id).toBe(DEFAULT_FONT_ID);
    expect(store.layer(1)!.axes).toEqual({ opsz: 14, wght: 400 });
  });

  it("names a variant whose font can't be had, and reads nothing", async () => {
    const offline = new FakeSource("registry", [INTER, LITERATA]);
    offline.load = async () => {
      throw new TypeError("Failed to fetch");
    };

    const { store } = await openStore(null, offline);
    await store.restored;

    expect(store.font(1)).toBeUndefined();
    expect(store.loadingName(1)).toBeUndefined();
    expect(store.fontName(1)).toBe("Inter");
    expect(store.info(1)).toBeNull();
    expect(offline.asked).toEqual([]);
    expect(store.failure).toBe("Couldn't load Inter. The network request failed.");
  });
});

describe("InspectStore features", () => {
  it("starts with every feature at the font's default", async () => {
    const store = await freshStore();

    expect(store.features(1)).toEqual({});
    expect(store.features(2)).toEqual({});
  });

  it("keeps the choices of each variant to itself", async () => {
    const store = await freshStore();

    store.setFeature(1, "ss01", true);
    store.setFeature(2, "zero", true);

    expect(store.features(1)).toEqual({ ss01: true });
    expect(store.features(2)).toEqual({ zero: true });
  });

  it("gives every other layer its choices that their fonts have", async () => {
    const { store, registry, google } = await openStore();
    google.release();
    registry.infos.set(
      INTER.id,
      fontInfo({ features: [feature("ss01"), feature("liga")] }),
    );

    await store.addLayer(LITERATA.id);
    store.setFeature(1, "ss01", true);
    store.setFeature(1, "ss05", true);
    store.setFeature(2, "liga", false);
    expect(store.sharesFeatures(1)).toBe(false);

    // C's features aren't read yet: every choice comes over
    store.info(2);
    await settle();
    store.shareFeatures(1);

    expect(store.features(2)).toEqual({ ss01: true });
    expect(store.features(3)).toEqual({ ss01: true, ss05: true });
    expect(store.sharesFeatures(1)).toBe(true);

    // A copy: the layers don't share one record
    store.setFeature(2, "ss01", undefined);
    expect(store.features(1)).toEqual({ ss01: true, ss05: true });
  });

  it("hands a feature back to the default, leaving no entry", async () => {
    const store = await freshStore();

    store.setFeature(1, "ss01", true);
    store.setFeature(1, "ss01", undefined);

    expect(store.features(1)).toEqual({});
    expect(store.features(2)).toEqual({});
  });

  it("resets every choice of one layer", async () => {
    const store = await freshStore();

    store.setFeature(1, "ss01", true);
    store.setFeature(2, "zero", true);
    store.resetFeatures(1);

    expect(store.features(1)).toEqual({});
    expect(store.features(2)).toEqual({ zero: true });
  });

  it("keeps choices through a change of font, a move, a reload", async () => {
    const saved = await savedAfter(async (store) => {
      show(store, "compare");
      store.setFeature(1, "onum", true);

      await store.pickFont(1, LATO.id);
      store.move(1, 1);
    });

    expect(saved.layers[LAYER_INDEX.b].features).toEqual({ onum: true });
    expect(saved.layers[LAYER_INDEX.b].id).toBe(1);

    const { store, google } = await openStore(saved);
    google.release();
    await store.restored;

    expect(store.features(1)).toEqual({ onum: true });
    expect(store.features(2)).toEqual({});
  });
});

describe("InspectStore instances", () => {
  it("moves the axes to a named instance", async () => {
    const store = await freshStore();

    store.applyInstance(1, { wght: 600, opsz: 32 });

    expect(store.layer(1)!.axes).toEqual({ opsz: 32, wght: 600 });
  });

  it("takes optical size out of the browser's hands", async () => {
    const store = await freshStore();
    expect(store.usesAutoOpsz(1)).toBe(true);

    store.applyInstance(1, { wght: 600, opsz: 32 });

    expect(store.usesAutoOpsz(1)).toBe(false);
    expect(store.axisValue(1, "opsz")).toBe(32);
  });

  it("follows the links of the knobs, and skips axes without one", async () => {
    const store = await freshStore();

    store.setLinked(WGHT, false);
    store.applyInstance(2, { wght: 700, slnt: -10 });

    expect(store.layer(1)!.axes.wght).toBe(400);
    expect(store.layer(2)!.axes).toEqual({ opsz: 14, wght: 700 });
  });
});

describe("InspectStore characters", () => {
  it("remembers the character filter", async () => {
    const saved = await savedAfter((store) => store.setCharacters("gaps"));

    expect(saved.characters).toBe("gaps");
  });

  it("filters the characters only while the layers' faces differ", async () => {
    const { store, google } = await openStore();
    google.release();

    store.setCharacters("common");
    expect(store.filtersCharacters).toBe(false);
    expect(store.characterFilter).toBe("all");

    // A and B on one font: still one face
    show(store, "characters");
    expect(store.characterFilter).toBe("all");

    await store.pickFont(2, LATO.id);
    expect(store.filtersCharacters).toBe(true);
    expect(store.characterFilter).toBe("common");

    show(store, "font");
    expect(store.characterFilter).toBe("all");
  });

  it("cycles the character filters, back to all after the last", async () => {
    const store = await freshStore();
    const seen = [store.state.characters];

    for (let i = 0; i < 3; i++) {
      store.cycleCharacters();
      seen.push(store.state.characters);
    }

    // One face on screen: no layer's own characters to ask for
    expect(seen).toEqual(["all", "common", "gaps", "all"]);
  });

  it("offers what each layer alone has, by its letter", async () => {
    const { store, google } = await openStore();
    google.release();

    await store.pickFont(2, LATO.id);
    show(store, "characters");

    expect(store.characterFilters).toEqual([
      "all",
      "common",
      "gaps",
      "only-z",
      "only-x",
    ]);

    store.setCharacters("only-x");
    expect(store.characterFilter).toBe("only-x");
    expect(store.onlyLayer("only-x")).toBe(2);
    expect(store.onlyLayer("gaps")).toBeUndefined();

    // The letter is the place: the layer moved to it is the one meant
    store.move(2, 0);
    expect(store.onlyLayer("only-x")).toBe(1);

    // A filter of a layer that is gone shows everything
    store.removeLayer(1);
    expect(store.characterFilter).toBe("all");
  });

  it("starts with the reference sections closed", async () => {
    const { state } = await freshStore();

    expect(state.collapsed).toMatchObject({
      features: true,
      about: true,
    });
    expect(state.collapsed.style).toBeUndefined();
  });
});

describe("InspectStore alignment and size matching", () => {
  /** A store comparing Inter (A) with Literata (B), metrics read. */
  async function comparing() {
    const { store, registry } = await openStore();

    const metrics = fontInfo().metrics;

    registry.infos.set(
      INTER.id,
      fontInfo({ metrics: { ...metrics, xHeight: 546, capHeight: 728 } }),
    );
    registry.infos.set(
      LITERATA.id,
      fontInfo({ metrics: { ...metrics, xHeight: 500, capHeight: 700 } }),
    );

    show(store, "compare");
    await store.pickFont(2, LITERATA.id);

    store.info(1);
    store.info(2);
    await settle();

    return store;
  }

  it("starts unaligned, at the sizes set", async () => {
    const store = await freshStore();

    expect(store.state.align).toBe("natural");
    expect(store.state.match).toBe("off");
  });

  it("aligns only the text of Versus", async () => {
    const store = await freshStore();
    store.setAlign("words");

    expect(store.alignment).toBe("natural");

    show(store, "compare");
    store.setCompare("overlay");
    expect(store.alignment).toBe("words");

    show(store, "characters");
    expect(store.alignment).toBe("natural");
  });

  it("sets B at the size where the chosen height equals A's", async () => {
    const store = await comparing();
    store.setSize(1, 40);

    expect(store.matchedSize(2)).toBeUndefined();
    expect(store.size(2)).toBe(40);

    store.setMatch("x-height");
    expect(store.size(1)).toBe(40);
    expect(store.size(2)).toBe(43.68);

    store.setMatch("cap-height");
    expect(store.size(2)).toBe(41.6);
  });

  it("matches nothing while B is off the stage", async () => {
    const store = await comparing();
    store.setMatch("x-height");
    show(store, "font");

    expect(store.size(2)).toBe(28);

    // Glyphs sets the characters at the matched size too
    show(store, "characters");
    expect(store.size(2)).not.toBe(28);
  });

  it("keeps the sizes set when a font states no such height", async () => {
    const store = await freshStore();
    show(store, "compare");
    store.setMatch("x-height");

    store.info(1);
    await settle();

    expect(store.matchedSize(2)).toBeUndefined();
    expect(store.size(2)).toBe(28);
  });

  it("picks the optical size of a matched B from the size it is set in", async () => {
    const store = await comparing();

    store.setLinked(OPSZ, true);
    store.setAutoOpsz(1, true);
    store.setMatch("x-height");

    expect(store.size(2)).toBe(30.58);
    expect(store.axisValue(2, "opsz")).toBe(30.58);
    expect(store.axisValue(1, "opsz")).toBe(28);
  });

  it("restores the alignment and the size matching", async () => {
    const saved = await savedAfter((store) => {
      store.setAlign("letters");
      store.setMatch("cap-height");
    });

    const { store } = await openStore(saved);

    expect(store.state.align).toBe("letters");
    expect(store.state.match).toBe("cap-height");
  });
});

describe("InspectStore font information", () => {
  it("reads a variant's font once it is asked for", async () => {
    const { store, registry } = await openStore();

    const info = fontInfo({ features: [feature("ss01")] });
    registry.infos.set(INTER.id, info);

    expect(store.info(1)).toBeUndefined();
    expect(store.info(1)).toBeUndefined();
    await settle();

    expect(store.info(1)?.features).toEqual(info.features);
    expect(registry.asked).toEqual(["registry:inter false undefined false"]);
  });

  it("reads the files at hand, and the rest only for the whole", async () => {
    const { store, registry } = await openStore();
    registry.unread = 3;

    store.info(1);
    await settle();

    expect(store.info(1)).toMatchObject({ unread: 3 });
    expect(registry.asked).toHaveLength(1);

    // The part stands in while the rest is read
    expect(store.info(1, true)).toMatchObject({ unread: 3 });
    await settle();

    expect(store.info(1)).toMatchObject({ unread: 0 });
    expect(registry.asked).toEqual([
      "registry:inter false undefined false",
      "registry:inter false undefined true",
    ]);
  });

  it("reads another face when a static family changes weight", async () => {
    const { store, google } = await openStore();
    google.release();

    await store.pickFont(1, LATO.id);
    store.setAxis(1, "wght", 700);

    store.info(1);
    await settle();

    store.setAxis(1, "wght", 300);
    expect(store.info(1)).toBeUndefined();
    await settle();

    expect(google.asked).toEqual([
      "google:lato false 700 false",
      "google:lato false 300 false",
    ]);
  });

  it("stays on one face along a variation axis", async () => {
    const { store, registry } = await openStore();

    store.info(1);
    await settle();

    store.setAxis(1, "wght", 650);
    store.setSize(1, 60);

    expect(store.info(1)).toBeDefined();
    expect(registry.asked).toHaveLength(1);
  });

  it("says when the files can't be read, and doesn't ask again", async () => {
    const { store, registry } = await openStore();
    let asked = 0;

    registry.info = async () => {
      asked++;
      throw new Error("HTTP 404");
    };

    expect(store.info(1)).toBeUndefined();
    await settle();

    expect(store.info(1)).toBeNull();
    expect(store.info(1)).toBeNull();
    expect(asked).toBe(1);
  });

  it("forgets a font that left every layer", async () => {
    const { store, google, registry } = await openStore();
    google.release();

    await store.pickFont(1, LITERATA.id);
    store.info(1);
    await settle();

    await store.pickFont(1, LATO.id);
    await store.pickFont(1, LITERATA.id);

    expect(store.info(1)).toBeUndefined();
    await settle();

    // Asked of the catalog again, which remembers: the source isn't
    expect(store.info(1)).toBeDefined();
    expect(registry.asked).toEqual(["registry:literata false undefined false"]);
  });

  it("waits for a font that is still on its way", async () => {
    const saved = await savedAfter(async (store) => {
      await store.pickFont(1, LATO.id);
    });

    const { store, google, registry } = await openStore(saved);

    // Nothing stands in, so nothing else is read
    expect(store.info(1)).toBeUndefined();
    await settle();
    expect(registry.asked).toEqual([]);

    google.release();
    await store.restored;

    store.info(1);
    await settle();

    expect(google.asked).toEqual(["google:lato false 400 false"]);
  });

  it("counts one face while A and B draw with the same files", async () => {
    const { store, google } = await openStore();
    google.release();

    expect(store.faces).toEqual([1]);

    show(store, "compare");
    expect(store.faces).toEqual([1]);

    // Another weight of a variable font is the same face
    store.setLinked(WGHT, false);
    store.setAxis(2, "wght", 700);
    expect(store.faces).toEqual([1]);

    await store.pickFont(2, LATO.id);
    expect(store.faces).toEqual([1, 2]);
  });
});

describe("InspectStore layers", () => {
  /** The ids of the layers, top first. */
  const order = (store: InspectStore) => store.layers.map((layer) => layer.id);

  /** The letters of the layers, top first. */
  const letters = (store: InspectStore) =>
    store.layers.map((layer) => store.letter(layer.id));

  it("adds a layer at the bottom, selected, on the next serial", async () => {
    const store = await freshStore();

    await store.addLayer(LITERATA.id);

    expect(order(store)).toEqual([1, 2, 3]);
    expect(store.selected).toBe(3);
    expect(store.font(3)?.id).toBe(LITERATA.id);

    // A serial freed in the middle is not taken again
    store.removeLayer(2);
    await store.addLayer(LATO.id);
    expect(order(store)).toEqual([1, 3, 4]);
  });

  it("gives a new layer the linked values, defaults for the rest", async () => {
    const store = await freshStore();

    store.setAxis(1, "wght", 700);
    store.setSize(1, 40);
    store.setLinked(SIZE_KEY, false);
    store.setSize(1, 60);

    await store.addLayer(LITERATA.id);

    // Linked weight follows; unlinked size and opsz start afresh
    expect(store.layer(3)!.axes.wght).toBe(700);
    expect(store.layer(3)!.size).toBe(28);
    expect(store.usesAutoOpsz(3)).toBe(true);
  });

  it("stops at the most layers", async () => {
    const store = await freshStore();

    while (!store.full) await store.addLayer(LITERATA.id);

    expect(store.layers).toHaveLength(LAYER_LIMIT);

    await store.addLayer(LATO.id);
    expect(store.layers).toHaveLength(LAYER_LIMIT);
    expect(store.layers.map((layer) => layer.fontId)).not.toContain(LATO.id);
  });

  it("takes a layer away again when its font can't be had", async () => {
    const store = await freshStore();

    await store.addLayer(BROKEN.id);

    expect(order(store)).toEqual([1, 2]);
    expect(store.failure).toMatch(/^Couldn't load Broken/);
  });

  it("selects the layer that takes a removed one's place", async () => {
    const store = await freshStore();
    await store.addLayer(LITERATA.id);

    store.select(2);
    store.removeLayer(2);
    expect(store.selected).toBe(3);

    store.removeLayer(3);
    expect(store.selected).toBe(1);

    store.removeLayer(1);
    expect(store.selected).toBeNull();
    expect(store.layers).toEqual([]);
  });

  it("reads sensibly with no layers at all", async () => {
    const store = await freshStore();
    for (const { id } of [...store.layers]) store.removeLayer(id);

    expect(store.visible).toEqual([]);
    expect(store.drawn).toEqual([]);
    expect(store.axisTags).toEqual([]);

    show(store, "compare");
    expect(store.reference).toBeUndefined();

    // Nothing to nudge, select or move
    store.nudgeSize(2);
    store.selectAt(0);
    store.moveSelected(1);

    // The Library's hand-off makes the first layer
    await store.openFont(LITERATA.id);
    expect(order(store)).toEqual([1]);
    expect(store.selected).toBe(1);
  });

  it("reorders by drag and by step, stopping at the ends", async () => {
    const store = await freshStore();
    await store.addLayer(LITERATA.id);

    store.move(3, 0);
    expect(order(store)).toEqual([3, 1, 2]);

    store.select(1);
    store.moveSelected(1);
    expect(order(store)).toEqual([3, 2, 1]);

    store.moveSelected(1);
    expect(order(store)).toEqual([3, 2, 1]);
  });

  it("selects a layer by its place, and none past the last", async () => {
    const store = await freshStore();
    await store.addLayer(LITERATA.id);
    store.move(3, 0);

    store.selectAt(0);
    expect(store.selected).toBe(3);

    store.selectAt(2);
    expect(store.selected).toBe(2);

    store.selectAt(3);
    expect(store.selected).toBe(2);
  });

  it("letters the layers by place, through a reorder", async () => {
    const store = await freshStore();
    await store.addLayer(LITERATA.id);
    store.select(3);

    expect(letters(store)).toEqual(["Z", "X", "C"]);
    expect(store.colour(3)).toBe("var(--layer-c)");

    // D moved on top reads A, and stays selected
    store.move(3, 0);
    expect(order(store)).toEqual([3, 1, 2]);
    expect(letters(store)).toEqual(["Z", "X", "C"]);
    expect(store.letter(3)).toBe("Z");
    expect(store.colour(3)).toBe("var(--layer-z)");
    expect(store.selected).toBe(3);

    // The elements keep their order, the oldest first
    expect(store.byAge).toEqual([1, 2, 3]);
  });

  it("letters the layers again after a removal, gapless", async () => {
    const store = await freshStore();
    await store.addLayer(LITERATA.id);
    store.select(3);

    store.removeLayer(2);
    expect(store.letter(1)).toBe("Z");
    expect(store.letter(3)).toBe("X");
    expect(store.letter(2)).toBeUndefined();
    expect(store.selected).toBe(3);

    // A new layer takes the next serial and the next letter
    await store.addLayer(LATO.id);
    expect(order(store)).toEqual([1, 3, 4]);
    expect(store.letter(4)).toBe("C");
  });

  it("keeps a hidden layer's place and letter", async () => {
    const store = await freshStore();
    show(store, "compare");

    store.setVisible(1, false);
    expect(store.letter(1)).toBe("Z");
    expect(store.letter(2)).toBe("X");
  });

  it("hides a layer from Compare and Characters, not from Font", async () => {
    const store = await freshStore();

    store.toggleVisible(1);
    expect(store.layer(1)!.visible).toBe(false);
    expect(store.drawn).toEqual([1]);

    show(store, "characters");
    expect(store.drawn).toEqual([2]);

    store.toggleVisible(1);
    expect(store.drawn).toEqual([1, 2]);
  });

  it("matches sizes to the first visible layer, as ordered", async () => {
    const { store, registry } = await openStore();
    const metrics = fontInfo().metrics;

    registry.infos.set(
      INTER.id,
      fontInfo({ metrics: { ...metrics, xHeight: 546 } }),
    );
    registry.infos.set(
      LITERATA.id,
      fontInfo({ metrics: { ...metrics, xHeight: 500 } }),
    );

    show(store, "compare");
    await store.pickFont(2, LITERATA.id);
    store.setMatch("x-height");
    store.info(1);
    store.info(2);
    await settle();

    expect(store.reference).toBe(1);
    expect(store.size(1)).toBe(28);
    expect(store.size(2)).toBe(30.58);

    store.move(2, 0);
    expect(store.reference).toBe(2);
    expect(store.size(2)).toBe(28);
    expect(store.size(1)).toBe(25.64);

    // A hidden reference hands over to the next
    store.setVisible(2, false);
    expect(store.reference).toBe(1);
    expect(store.size(1)).toBe(28);
  });

  it("links a knob from the selected layer", async () => {
    const store = await freshStore();
    await store.addLayer(LITERATA.id);

    store.setLinked(WGHT, false);
    store.setAxis(3, "wght", 300);
    store.select(3);
    store.setLinked(WGHT, true);

    expect(store.layers.map((layer) => layer.axes.wght)).toEqual([
      300, 300, 300,
    ]);
  });

  describe("slots", () => {
    /** What a press on each of a family's slots does, by letter. */
    const actions = (store: InspectStore, familyId: string): string[] =>
      store.slots(familyId).map(({ letter, action }) => `${letter} ${action}`);

    const fontIds = (store: InspectStore): string[] =>
      store.layers.map((layer) => layer.fontId);

    it("offer every layer, then the next free letter", async () => {
      const store = await freshStore();

      expect(actions(store, LITERATA.id)).toEqual([
        "Z replace",
        "X replace",
        "C add",
      ]);

      // The family's own layers take it off
      expect(actions(store, DEFAULT_FONT_ID)).toEqual([
        "Z remove",
        "X remove",
        "C add",
      ]);
    });

    it("offer the layers alone once there is no room", async () => {
      const store = await freshStore();
      while (!store.full) await store.addLayer(LITERATA.id);

      expect(actions(store, LATO.id)).toEqual([
        "Z replace",
        "X replace",
        "C replace",
        "V replace",
      ]);
    });

    it("offer a first layer while there is none", async () => {
      const store = await freshStore();
      for (const { id } of [...store.layers]) store.removeLayer(id);

      expect(actions(store, LITERATA.id)).toEqual(["Z add"]);
    });

    it("add a layer on the next free letter", async () => {
      const store = await freshStore();

      store.pressSlot(2, LITERATA.id);
      await settle();

      expect(order(store)).toEqual([1, 2, 3]);
      expect(fontIds(store)).toEqual([
        DEFAULT_FONT_ID,
        DEFAULT_FONT_ID,
        LITERATA.id,
      ]);
    });

    it("put the family on another layer, in its place", async () => {
      const store = await freshStore();
      store.select(2);

      store.pressSlot(0, LITERATA.id);
      await settle();

      expect(order(store)).toEqual([1, 2]);
      expect(fontIds(store)).toEqual([LITERATA.id, DEFAULT_FONT_ID]);
      expect(store.selected).toBe(2);
    });

    it("take the family's own layer away, and only that one", async () => {
      const store = await freshStore();

      store.pressSlot(1, DEFAULT_FONT_ID);

      expect(order(store)).toEqual([1]);
    });

    it("do nothing past the next free letter", async () => {
      const store = await freshStore();

      store.pressSlot(3, LITERATA.id);
      await settle();

      expect(order(store)).toEqual([1, 2]);
      expect(fontIds(store)).toEqual([DEFAULT_FONT_ID, DEFAULT_FONT_ID]);
    });
  });

  it("restores the layers, their order and the selection", async () => {
    const saved = await savedAfter(async (store) => {
      await store.addLayer(LITERATA.id);
      store.move(3, 0);
      store.setVisible(1, false);
      store.select(2);
    });

    const { store } = await openStore(saved);
    await store.restored;

    expect(order(store)).toEqual([3, 1, 2]);
    expect(store.layer(1)!.visible).toBe(false);
    expect(store.selected).toBe(2);
    expect(store.font(3)?.id).toBe(LITERATA.id);
  });
});
