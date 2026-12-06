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
  FONT_KEY,
  type InspectMode,
  type InspectState,
  InspectStore,
  PANEL_LIMITS,
  SIZE_KEY,
  SIZE_LIMITS,
} from "../src/inspect/inspect.svelte";
import { FakeSource, family, feature, fontInfo } from "./catalog/fixtures";

const WGHT = axisKey("wght");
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

  const screen = { mode: "specimen" as InspectMode | null };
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

  it("starts both variants on the default font, at its defaults", async () => {
    const { state } = await freshStore();

    for (const variant of [state.variants.a, state.variants.b]) {
      expect(variant.fontId).toBe(DEFAULT_FONT_ID);
      expect(variant.axes).toEqual({ opsz: 14, wght: 400 });
    }
  });

  it("writes a linked knob to both variants", async () => {
    const store = await freshStore();

    store.setAxis("a", "wght", 650);
    store.setSize("b", 40);

    expect(store.state.variants.a.axes.wght).toBe(650);
    expect(store.state.variants.b.axes.wght).toBe(650);
    expect(store.state.variants.a.size).toBe(40);
  });

  it("writes an unlinked knob to one variant", async () => {
    const store = await freshStore();

    store.setLinked(WGHT, false);
    store.setAxis("b", "wght", 650);

    expect(store.state.variants.a.axes.wght).toBe(400);
    expect(store.state.variants.b.axes.wght).toBe(650);
  });

  it("copies A onto B when a knob is linked again", async () => {
    const store = await freshStore();

    store.setLinked(SIZE_KEY, false);
    store.setSize("b", 96);
    store.setLinked(SIZE_KEY, true);

    expect(store.state.variants.b.size).toBe(store.state.variants.a.size);
  });

  it("keeps values inside the knob's range", async () => {
    const store = await freshStore();

    store.setAxis("a", "wght", 5000);
    store.setSize("a", 0);

    expect(store.state.variants.a.axes.wght).toBe(900);
    expect(store.state.variants.a.size).toBe(SIZE_LIMITS.min);
  });

  it("clamps a linked axis to each variant's own font", async () => {
    const store = await freshStore();

    store.setLinked(FONT_KEY, false);
    await store.pickFont("b", LITERATA.id);
    store.setAxis("a", "wght", 100);

    // Inter goes down to 100, Literata stops at 200
    expect(store.state.variants.a.axes.wght).toBe(100);
    expect(store.state.variants.b.axes.wght).toBe(200);
  });

  it("refits the axes when the font changes", async () => {
    const store = await freshStore();
    store.setLinked(FONT_KEY, true);

    store.setAxis("a", "opsz", 14);
    await store.pickFont("a", LITERATA.id);

    // Literata's `opsz` runs 7 to 72: 14 survives, on both variants
    expect(store.state.variants.b.fontId).toBe(LITERATA.id);
    expect(store.state.variants.a.axes).toEqual({ opsz: 14, wght: 400 });
  });

  it("starts with the families apart", async () => {
    const store = await freshStore();

    await store.pickFont("a", LITERATA.id);

    expect(store.isLinked(FONT_KEY)).toBe(false);
    expect(store.state.variants.b.fontId).toBe(DEFAULT_FONT_ID);
  });

  it("derives auto optical size from the font size", async () => {
    const store = await freshStore();

    // A starts on auto, B on the axis default
    expect(store.usesAutoOpsz("a")).toBe(true);
    expect(store.usesAutoOpsz("b")).toBe(false);

    store.setSize("a", 20);
    expect(store.axisValue("a", "opsz")).toBe(20);

    store.setSize("a", 200);
    expect(store.axisValue("a", "opsz")).toBe(32);
  });

  it("links auto optical size along with the axis", async () => {
    const store = await freshStore();

    store.setLinked(OPSZ, true);
    expect(store.usesAutoOpsz("b")).toBe(true);

    store.setAutoOpsz("a", false);
    expect(store.usesAutoOpsz("b")).toBe(false);
  });

  it("lists the axes of the fonts on screen", async () => {
    const store = await freshStore();

    expect(store.visible).toEqual(["a"]);
    expect(store.axisTags).toEqual(["opsz", "wght"]);

    show(store, "versus");
    store.setCompare("overlay");
    store.setOverlay("difference");

    expect(store.visible).toEqual(["a", "b"]);
    expect(store.layout).toBe("difference");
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
  it("shows one variant in Specimen, A first", async () => {
    const store = await freshStore();

    expect(store.mode).toBe("specimen");
    expect(store.comparing).toBe(false);
    expect(store.layout).toBe("single");
    expect(store.alone).toBe("a");

    store.setSpecimen("b");
    expect(store.visible).toEqual(["b"]);
    expect(store.alone).toBe("b");
  });

  it("shows A and B in Versus and in Glyphs, split first", async () => {
    const store = await freshStore();

    for (const mode of ["versus", "glyphs"] as const) {
      show(store, mode);

      expect(store.comparing).toBe(true);
      expect(store.visible).toEqual(["a", "b"]);
      expect(store.layout).toBe("split");
    }
  });

  it("keeps what is selected through a change of mode", async () => {
    const store = await freshStore();

    store.setLinked(FONT_KEY, false);
    await store.pickFont("b", LITERATA.id);
    store.setSize("a", 40);
    store.setText("Hamburgefonstiv");

    const before = JSON.stringify(store.state);

    for (const mode of ["versus", "glyphs", "specimen"] as const) {
      show(store, mode);

      expect(JSON.stringify(store.state)).toBe(before);
      expect(store.font("b")?.id).toBe(LITERATA.id);
    }
  });

  it("shows nothing while another mode is on screen", async () => {
    const store = await freshStore();
    show(store, null);

    expect(store.visible).toEqual([]);
    expect(store.axisTags).toEqual([]);

    // A and B stay claimed: they come back as they were
    expect(store.font("a")?.id).toBe(DEFAULT_FONT_ID);
  });
});

describe("InspectStore from the keyboard", () => {
  it("nudges a linked knob on both variants", async () => {
    const store = await freshStore();

    store.nudgeSize(2);
    store.nudgeAxis("wght", 10);

    for (const variant of Object.values(store.state.variants)) {
      expect(variant.size).toBe(30);
      expect(variant.axes.wght).toBe(410);
    }
  });

  it("keeps a linked knob on one value across two ranges", async () => {
    const store = await freshStore();

    // Literata's weight starts at 200, Inter's at 100
    show(store, "versus");
    store.setLinked(FONT_KEY, false);
    await store.pickFont("b", LITERATA.id);

    store.nudgeAxis("wght", -1000);
    expect(store.state.variants.a.axes.wght).toBe(100);
    expect(store.state.variants.b.axes.wght).toBe(200);

    store.nudgeAxis("wght", 150);
    expect(store.state.variants.a.axes.wght).toBe(250);
    expect(store.state.variants.b.axes.wght).toBe(250);
  });

  it("nudges each variant on screen, keeping their difference", async () => {
    const store = await freshStore();

    show(store, "versus");
    store.setLinked(SIZE_KEY, false);
    store.setSize("b", 40);

    store.nudgeSize(-10);

    expect(store.state.variants.a.size).toBe(18);
    expect(store.state.variants.b.size).toBe(30);
  });

  it("leaves a hidden B alone once its knob is unlinked", async () => {
    const store = await freshStore();

    store.setLinked(WGHT, false);
    store.nudgeAxis("wght", 100);

    expect(store.state.variants.a.axes.wght).toBe(500);
    expect(store.state.variants.b.axes.wght).toBe(400);
  });

  it("stops a nudge at the end of the range", async () => {
    const store = await freshStore();

    store.nudgeSize(-1000);
    expect(store.state.variants.a.size).toBe(SIZE_LIMITS.min);

    store.nudgeAxis("wght", 1000);
    expect(store.state.variants.a.axes.wght).toBe(900);
  });

  it("nudges a static family to its next weight", async () => {
    const store = await freshStore();
    await store.pickFont("a", LATO.id);

    store.nudgeAxis("wght", 10);
    expect(store.state.variants.a.axes.wght).toBe(700);

    store.nudgeAxis("wght", 10);
    expect(store.state.variants.a.axes.wght).toBe(700);

    store.nudgeAxis("wght", -100);
    expect(store.state.variants.a.axes.wght).toBe(400);
  });

  it("shows one variant alone over an overlay, then the overlay", async () => {
    const store = await freshStore();

    show(store, "glyphs");
    store.setCompare("overlay");
    store.setOverlay("difference");

    store.toggleSolo("a");
    expect(store.layout).toBe("solo");
    expect(store.alone).toBe("a");

    store.toggleSolo("b");
    expect(store.alone).toBe("b");

    store.toggleSolo("b");
    expect(store.layout).toBe("difference");
  });

  it("shows nobody alone outside an overlay, or once it changes", async () => {
    const store = await freshStore();

    show(store, "versus");
    store.toggleSolo("a");
    expect(store.layout).toBe("split");

    store.setCompare("overlay");
    store.toggleSolo("b");
    store.setOverlay("tint");
    expect(store.layout).toBe("tint");

    store.toggleSolo("b");
    store.setCompare("split");
    expect(store.solo).toBeNull();

    // Specimen shows its own variant, an overlay's solo aside
    store.setCompare("overlay");
    store.toggleSolo("b");
    show(store, "specimen");
    store.toggleSolo("a");

    expect(store.layout).toBe("single");
    expect(store.alone).toBe("a");
    expect(store.solo).toBe("b");
  });

  it("swaps everything A and B are set to", async () => {
    const store = await freshStore();

    show(store, "versus");
    store.setLinked(FONT_KEY, false);
    store.setLinked(SIZE_KEY, false);

    await store.pickFont("b", LATO.id);
    store.setSize("b", 40);

    const { a, b } = JSON.parse(JSON.stringify(store.state.variants));
    store.swap();

    expect(store.state.variants).toEqual({ a: b, b: a });
    expect(store.font("a")?.id).toBe(LATO.id);
  });

  it("doesn't swap with B off screen or a font on its way", async () => {
    const { store, google } = await openStore();

    expect(store.swappable).toBe(false);

    show(store, "versus");
    expect(store.swappable).toBe(true);

    store.setLinked(FONT_KEY, false);
    const picking = store.pickFont("b", LATO.id);
    expect(store.swappable).toBe(false);

    store.swap();
    expect(store.state.variants.b.fontId).toBe(DEFAULT_FONT_ID);

    google.release();
    await picking;

    expect(store.swappable).toBe(true);
  });

  it("gives B a font knob of its own", async () => {
    const store = await freshStore();

    store.setLinked(FONT_KEY, true);
    store.separateFont();

    expect(store.isLinked(FONT_KEY)).toBe(false);
  });
});

describe("InspectStore with a static family", () => {
  it("gives it a weight knob that snaps and an italic switch", async () => {
    const store = await freshStore();
    await store.pickFont("a", LATO.id);

    expect(store.axis("a", "wght")?.stops).toEqual([300, 400, 700]);
    expect(store.axis("a", "ital")?.stops).toEqual([0, 1]);

    store.setAxis("a", "wght", 590);
    expect(store.state.variants.a.axes.wght).toBe(700);

    store.setAxis("a", "wght", 310);
    expect(store.state.variants.a.axes.wght).toBe(300);
  });

  it("snaps the weight it arrives with", async () => {
    const store = await freshStore();

    store.setAxis("a", "wght", 650);
    await store.pickFont("a", LATO.id);

    expect(store.state.variants.a.axes).toEqual({ wght: 700, ital: 0 });
  });

  it("names the style the family lacks", async () => {
    const store = await freshStore();
    await store.pickFont("a", LATO.id);

    store.setAxis("a", "ital", 1);
    expect(store.missingStyle("a")).toBeUndefined();

    store.setAxis("a", "wght", 700);
    expect(store.missingStyle("a")).toBe("No italic at 700");

    store.setAxis("a", "ital", 0);
    expect(store.missingStyle("a")).toBeUndefined();
  });
});

describe("InspectStore loading fonts", () => {
  it("keeps the old font on screen until the new one is here", async () => {
    const { store, google } = await openStore();

    const picked = store.pickFont("a", LATO.id);

    expect(store.loadingName("a")).toBe("Lato");
    expect(store.font("a")?.id).toBe(DEFAULT_FONT_ID);

    google.release();
    await picked;

    expect(store.loadingName("a")).toBeUndefined();
    expect(store.font("a")?.id).toBe(LATO.id);
    expect(store.notice).toMatchObject({ failed: false });
  });

  it("puts a picked font on B alone once the knob is unlinked", async () => {
    const store = await freshStore();

    store.setLinked(FONT_KEY, false);
    await store.pickFont("b", LATO.id);

    expect(store.state.variants.a.fontId).toBe(DEFAULT_FONT_ID);
    expect(store.state.variants.b.fontId).toBe(LATO.id);
  });

  it("lets the last pick win", async () => {
    const { store, google } = await openStore();

    const first = store.pickFont("a", LATO.id);
    const second = store.pickFont("a", LITERATA.id);

    google.release();
    await Promise.all([first, second]);

    expect(store.state.variants.a.fontId).toBe(LITERATA.id);
  });

  it("says so when a font can't be loaded, and stays put", async () => {
    const store = await freshStore();

    await store.pickFont("a", BROKEN.id);

    expect(store.state.variants.a.fontId).toBe(DEFAULT_FONT_ID);
    expect(store.notice).toEqual({
      text: "Couldn't load Broken. HTTP 404",
      failed: true,
    });
  });

  it("claims the fonts on its variants, and the one on its way", async () => {
    const { store, google, memory } = await openStore();
    store.setLinked(FONT_KEY, true);

    const picked = store.pickFont("a", LATO.id);

    // Claimed before it is here: it can't be released on arrival
    expect(memory.holds(LATO.id)).toBe(true);
    expect(memory.holds(DEFAULT_FONT_ID)).toBe(true);

    google.release();
    await picked;

    expect(memory.holds(LATO.id)).toBe(true);
    expect(memory.holds(DEFAULT_FONT_ID)).toBe(false);
  });

  it("lets go of a font that left both variants", async () => {
    const { store, google, memory } = await openStore();
    google.release();

    await store.pickFont("b", LATO.id);

    expect(memory.holds(LATO.id)).toBe(true);
    expect(memory.holds(DEFAULT_FONT_ID)).toBe(true);

    await store.pickFont("b", LITERATA.id);

    expect(memory.holds(LATO.id)).toBe(false);
    expect(store.font("b")?.id).toBe(LITERATA.id);

    // Back again: loaded anew, since nothing kept it
    const loads = google.loads;
    await store.pickFont("b", LATO.id);

    expect(google.loads).toBe(loads + 1);
    expect(store.font("b")?.id).toBe(LATO.id);
  });

  it("lets go of a font whose load failed", async () => {
    const { store, google, memory } = await openStore();
    google.release();

    await store.pickFont("a", BROKEN.id);

    expect(memory.holds(BROKEN.id)).toBe(false);
  });

  it("opens a font as B alone, the font knob linked or not", async () => {
    const store = await freshStore();

    store.setLinked(FONT_KEY, true);
    await store.openFont("b", LATO.id);

    expect(store.isLinked(FONT_KEY)).toBe(false);
    expect(store.state.variants.a.fontId).toBe(DEFAULT_FONT_ID);
    expect(store.state.variants.b.fontId).toBe(LATO.id);
  });

  it("restores saved fonts with the values they had", async () => {
    const saved = await savedAfter(async (store) => {
      await store.pickFont("a", LATO.id);
      store.setAxis("a", "wght", 700);
      store.setAxis("a", "ital", 1);
    });

    const { store, google } = await openStore(saved);

    // Not here yet: nothing stands in, the values wait
    expect(store.font("a")).toBeUndefined();
    expect(store.loadingName("a")).toBe("Lato");
    expect(store.state.variants.a.axes).toEqual({ wght: 700, ital: 1 });

    google.release();
    await store.restored;

    expect(store.font("a")?.id).toBe(LATO.id);
    expect(store.state.variants.a.axes).toEqual({ wght: 700, ital: 1 });
  });

  it("falls back to the default font when a saved one is gone", async () => {
    const saved = await savedAfter(() => {});
    saved.variants.a.fontId = "user:gone.ttf";

    const { store } = await openStore(saved);
    await store.restored;

    expect(store.state.variants.a.fontId).toBe(DEFAULT_FONT_ID);
    expect(store.font("a")?.id).toBe(DEFAULT_FONT_ID);
    expect(store.notice).toEqual({
      text: "Couldn't load gone.ttf. It is no longer in the catalog.",
      failed: true,
    });
  });

  it("falls back from a source that is gone, as the built-in one", async () => {
    const saved = await savedAfter(() => {});
    saved.variants.a.fontId = "bundled:inter";
    saved.variants.b.fontId = "bundled:literata";

    const { store } = await openStore(saved);
    await store.restored;

    expect(store.state.variants.a.fontId).toBe(DEFAULT_FONT_ID);
    expect(store.state.variants.b.fontId).toBe(DEFAULT_FONT_ID);
    expect(store.font("b")?.id).toBe(DEFAULT_FONT_ID);
  });

  it("shows nothing until the default font is here", async () => {
    const registry = new GatedSource("registry", [INTER, LITERATA]);
    const { store } = await openStore(null, registry);

    expect(store.font("a")).toBeUndefined();
    expect(store.loadingName("a")).toBe("Inter");
    expect(store.info("a")).toBeUndefined();
    expect(store.axisTags).toEqual([]);

    registry.release();
    await store.restored;

    expect(store.font("a")?.id).toBe(DEFAULT_FONT_ID);
    expect(store.state.variants.a.axes).toEqual({ opsz: 14, wght: 400 });
  });

  it("names a variant whose font can't be had, and reads nothing", async () => {
    const offline = new FakeSource("registry", [INTER, LITERATA]);
    offline.load = async () => {
      throw new TypeError("Failed to fetch");
    };

    const { store } = await openStore(null, offline);
    await store.restored;

    expect(store.font("a")).toBeUndefined();
    expect(store.loadingName("a")).toBeUndefined();
    expect(store.fontName("a")).toBe("Inter");
    expect(store.info("a")).toBeNull();
    expect(offline.asked).toEqual([]);
    expect(store.notice).toEqual({
      text: "Couldn't load Inter. The network request failed.",
      failed: true,
    });
  });
});

describe("InspectStore features", () => {
  it("starts with every feature at the font's default", async () => {
    const store = await freshStore();

    expect(store.features("a")).toEqual({});
    expect(store.features("b")).toEqual({});
  });

  it("keeps the choices of each variant to itself", async () => {
    const store = await freshStore();

    store.setFeature("a", "ss01", true);
    store.setFeature("b", "zero", true);

    expect(store.features("a")).toEqual({ ss01: true });
    expect(store.features("b")).toEqual({ zero: true });
  });

  it("copies the other's choices that its own font has", async () => {
    const { store, registry } = await openStore();
    registry.infos.set(
      INTER.id,
      fontInfo({ features: [feature("ss01"), feature("liga")] }),
    );

    store.setFeature("a", "ss01", true);
    store.setFeature("a", "ss05", true);
    store.setFeature("b", "liga", false);

    // B's features aren't read yet: every choice comes over
    expect(store.otherFeatures("b")).toEqual({ ss01: true, ss05: true });

    store.info("b");
    await settle();
    store.copyFeatures("b");

    expect(store.features("b")).toEqual({ ss01: true });

    // A copy: the two variants don't share one record
    store.setFeature("b", "ss01", undefined);
    expect(store.features("a")).toEqual({ ss01: true, ss05: true });
  });

  it("hands a feature back to the default, leaving no entry", async () => {
    const store = await freshStore();

    store.setFeature("a", "ss01", true);
    store.setFeature("a", "ss01", undefined);

    expect(store.features("a")).toEqual({});
    expect(store.features("b")).toEqual({});
  });

  it("resets every choice of one variant", async () => {
    const store = await freshStore();

    store.setFeature("a", "ss01", true);
    store.setFeature("b", "zero", true);
    store.resetFeatures("a");

    expect(store.features("a")).toEqual({});
    expect(store.features("b")).toEqual({ zero: true });
  });

  it("keeps the choices through a change of font, a swap and a reload", async () => {
    const saved = await savedAfter(async (store) => {
      show(store, "versus");
      store.setLinked(FONT_KEY, false);
      store.setFeature("a", "onum", true);

      await store.pickFont("a", LATO.id);
      store.swap();
    });

    expect(saved.variants.b.features).toEqual({ onum: true });

    const { store, google } = await openStore(saved);
    google.release();
    await store.restored;

    expect(store.features("b")).toEqual({ onum: true });
    expect(store.features("a")).toEqual({});
  });
});

describe("InspectStore instances", () => {
  it("moves the axes to a named instance", async () => {
    const store = await freshStore();

    store.applyInstance("a", { wght: 600, opsz: 32 });

    expect(store.state.variants.a.axes).toEqual({ opsz: 32, wght: 600 });
  });

  it("takes optical size out of the browser's hands", async () => {
    const store = await freshStore();
    expect(store.usesAutoOpsz("a")).toBe(true);

    store.applyInstance("a", { wght: 600, opsz: 32 });

    expect(store.usesAutoOpsz("a")).toBe(false);
    expect(store.axisValue("a", "opsz")).toBe(32);
  });

  it("follows the links of the knobs, and skips axes without one", async () => {
    const store = await freshStore();

    store.setLinked(WGHT, false);
    store.applyInstance("b", { wght: 700, slnt: -10 });

    expect(store.state.variants.a.axes.wght).toBe(400);
    expect(store.state.variants.b.axes).toEqual({ opsz: 14, wght: 700 });
  });
});

describe("InspectStore characters", () => {
  it("remembers the character filter", async () => {
    const saved = await savedAfter((store) => store.setCharacters("only-b"));

    expect(saved.characters).toBe("only-b");
  });

  it("filters the characters only while A and B differ", async () => {
    const { store, google } = await openStore();
    google.release();

    store.setCharacters("both");
    expect(store.filtersCharacters).toBe(false);
    expect(store.characterFilter).toBe("all");

    // A and B on one font: still one face
    show(store, "glyphs");
    expect(store.characterFilter).toBe("all");

    store.setLinked(FONT_KEY, false);
    await store.pickFont("b", LATO.id);
    expect(store.filtersCharacters).toBe(true);
    expect(store.characterFilter).toBe("both");

    show(store, "specimen");
    expect(store.characterFilter).toBe("all");
  });

  it("cycles the character filters, back to all after the last", async () => {
    const store = await freshStore();
    const seen = [store.state.characters];

    for (let i = 0; i < 4; i++) {
      store.cycleCharacters();
      seen.push(store.state.characters);
    }

    expect(seen).toEqual(["all", "both", "only-a", "only-b", "all"]);
  });

  it("starts with the reference sections closed", async () => {
    const { state } = await freshStore();

    expect(state.collapsed).toMatchObject({
      "features:a": true,
      "features:b": true,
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

    show(store, "versus");
    await store.openFont("b", LITERATA.id);

    store.info("a");
    store.info("b");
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

    show(store, "versus");
    store.setCompare("overlay");
    expect(store.alignment).toBe("words");

    show(store, "glyphs");
    expect(store.alignment).toBe("natural");
  });

  it("sets B at the size where the chosen height equals A's", async () => {
    const store = await comparing();
    store.setSize("a", 40);

    expect(store.matchedSize).toBeUndefined();
    expect(store.size("b")).toBe(40);

    store.setMatch("x-height");
    expect(store.size("a")).toBe(40);
    expect(store.size("b")).toBe(43.68);

    store.setMatch("cap-height");
    expect(store.size("b")).toBe(41.6);
  });

  it("matches nothing while B is off the stage", async () => {
    const store = await comparing();
    store.setMatch("x-height");
    show(store, "specimen");

    expect(store.size("b")).toBe(28);

    // Glyphs sets the characters at the matched size too
    show(store, "glyphs");
    expect(store.size("b")).not.toBe(28);
  });

  it("keeps the sizes set when a font states no such height", async () => {
    const store = await freshStore();
    show(store, "versus");
    store.setMatch("x-height");

    store.info("a");
    await settle();

    expect(store.matchedSize).toBeUndefined();
    expect(store.size("b")).toBe(28);
  });

  it("picks the optical size of a matched B from the size it is set in", async () => {
    const store = await comparing();

    store.setLinked(OPSZ, true);
    store.setAutoOpsz("a", true);
    store.setMatch("x-height");

    expect(store.size("b")).toBe(30.58);
    expect(store.axisValue("b", "opsz")).toBe(30.58);
    expect(store.axisValue("a", "opsz")).toBe(28);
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

    expect(store.info("a")).toBeUndefined();
    expect(store.info("a")).toBeUndefined();
    await settle();

    expect(store.info("a")?.features).toEqual(info.features);
    expect(registry.asked).toEqual(["registry:inter false undefined false"]);
  });

  it("reads the files at hand, and the rest only for the whole", async () => {
    const { store, registry } = await openStore();
    registry.unread = 3;

    store.info("a");
    await settle();

    expect(store.info("a")).toMatchObject({ unread: 3 });
    expect(registry.asked).toHaveLength(1);

    // The part stands in while the rest is read
    expect(store.info("a", true)).toMatchObject({ unread: 3 });
    await settle();

    expect(store.info("a")).toMatchObject({ unread: 0 });
    expect(registry.asked).toEqual([
      "registry:inter false undefined false",
      "registry:inter false undefined true",
    ]);
  });

  it("reads another face when a static family changes weight", async () => {
    const { store, google } = await openStore();
    google.release();

    await store.pickFont("a", LATO.id);
    store.setAxis("a", "wght", 700);

    store.info("a");
    await settle();

    store.setAxis("a", "wght", 300);
    expect(store.info("a")).toBeUndefined();
    await settle();

    expect(google.asked).toEqual([
      "google:lato false 700 false",
      "google:lato false 300 false",
    ]);
  });

  it("stays on one face along a variation axis", async () => {
    const { store, registry } = await openStore();

    store.info("a");
    await settle();

    store.setAxis("a", "wght", 650);
    store.setSize("a", 60);

    expect(store.info("a")).toBeDefined();
    expect(registry.asked).toHaveLength(1);
  });

  it("says when the files can't be read, and doesn't ask again", async () => {
    const { store, registry } = await openStore();
    let asked = 0;

    registry.info = async () => {
      asked++;
      throw new Error("HTTP 404");
    };

    expect(store.info("a")).toBeUndefined();
    await settle();

    expect(store.info("a")).toBeNull();
    expect(store.info("a")).toBeNull();
    expect(asked).toBe(1);
  });

  it("forgets a font that left both variants", async () => {
    const { store, google, registry } = await openStore();
    google.release();

    await store.pickFont("a", LITERATA.id);
    store.info("a");
    await settle();

    await store.pickFont("a", LATO.id);
    await store.pickFont("a", LITERATA.id);

    expect(store.info("a")).toBeUndefined();
    await settle();

    // Asked of the catalog again, which remembers: the source isn't
    expect(store.info("a")).toBeDefined();
    expect(registry.asked).toEqual(["registry:literata false undefined false"]);
  });

  it("waits for a font that is still on its way", async () => {
    const saved = await savedAfter(async (store) => {
      await store.pickFont("a", LATO.id);
    });

    const { store, google, registry } = await openStore(saved);

    // Nothing stands in, so nothing else is read
    expect(store.info("a")).toBeUndefined();
    await settle();
    expect(registry.asked).toEqual([]);

    google.release();
    await store.restored;

    store.info("a");
    await settle();

    expect(google.asked).toEqual(["google:lato false 400 false"]);
  });

  it("counts one face while A and B draw with the same files", async () => {
    const { store, google } = await openStore();
    google.release();

    expect(store.faces).toEqual(["a"]);

    show(store, "versus");
    expect(store.faces).toEqual(["a"]);

    // Another weight of a variable font is the same face
    store.setLinked(WGHT, false);
    store.setAxis("b", "wght", 700);
    expect(store.faces).toEqual(["a"]);

    store.setLinked(FONT_KEY, false);
    await store.pickFont("b", LATO.id);
    expect(store.faces).toEqual(["a", "b"]);
  });
});
