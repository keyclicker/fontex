import { describe, expect, it } from "vitest";

import {
  Catalog,
  DEFAULT_FONT_ID,
  type Family,
  FontCache,
  FontMemory,
  SystemSource,
  UserData,
  UserSource,
} from "../src/catalog";
import {
  axisKey,
  type CompareState,
  CompareStore,
  FONT_KEY,
  PANEL_LIMITS,
  SIZE_KEY,
  SIZE_LIMITS,
} from "../src/compare/compare.svelte";
import { Fonts } from "../src/fonts/fonts.svelte";
import { FakeSource, family } from "./catalog/fixtures";

const WGHT = axisKey("wght");
const OPSZ = axisKey("opsz");

// ---------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------

const INTER = family("bundled", "Inter", {
  axes: [
    { tag: "opsz", min: 14, default: 14, max: 32 },
    { tag: "wght", min: 100, default: 400, max: 900 },
  ],
});

const LITERATA = family("bundled", "Literata", {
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

/** A store over the fixture families, with `saved` as its past. */
async function openStore(saved: CompareState | null = null) {
  const google = new GatedSource("google", [LATO, BROKEN]);
  const userData = await UserData.open(noStorage);
  const memory = new FontMemory();

  const fonts = new Fonts({
    catalog: new Catalog(
      [new FakeSource("bundled", [INTER, LITERATA]), google],
      userData,
    ),
    userData,
    system: new SystemSource({ permission: async () => "prompt" }),
    user: new UserSource(),
    cache: new FontCache(),
    memory,
  });

  const store = await CompareStore.open(fonts, saved);

  return { store, google, memory };
}

/** A fresh store, with every font loading at once. */
async function freshStore(): Promise<CompareStore> {
  const { store, google } = await openStore();
  google.release();

  return store;
}

/** The state a session leaves behind after `change`. */
async function savedAfter(
  change: (store: CompareStore) => Promise<void> | void,
): Promise<CompareState> {
  const store = await freshStore();
  await change(store);

  return JSON.parse(JSON.stringify(store.state));
}

// ---------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------

describe("CompareStore", () => {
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

    store.setAxis("a", "opsz", 14);
    await store.pickFont("a", LITERATA.id);

    // Literata's `opsz` runs 7 to 72: 14 survives, on both variants
    expect(store.state.variants.b.fontId).toBe(LITERATA.id);
    expect(store.state.variants.a.axes).toEqual({ opsz: 14, wght: 400 });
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

    store.setCompare("overlay");
    store.setOverlay("flip");

    expect(store.visible).toEqual(["a", "b"]);
    expect(store.view).toBe("flip");
  });

  it("rounds and clamps the panel width", async () => {
    const store = await freshStore();

    store.setPanelWidth(320.6);
    expect(store.state.panelWidth).toBe(321);

    store.setPanelWidth(10_000);
    expect(store.state.panelWidth).toBe(PANEL_LIMITS.max);
  });
});

describe("CompareStore from the keyboard", () => {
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
    store.setCompare("split");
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

    store.setCompare("split");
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

  it("flips the variant the Flip overlay shows", async () => {
    const store = await freshStore();

    store.flip();
    expect(store.state.shown).toBe("b");

    store.flip();
    expect(store.state.shown).toBe("a");
  });

  it("swaps everything A and B are set to", async () => {
    const store = await freshStore();

    store.setCompare("split");
    store.setLinked(FONT_KEY, false);
    store.setLinked(SIZE_KEY, false);

    await store.pickFont("b", LATO.id);
    store.setSize("b", 40);

    const { a, b } = JSON.parse(JSON.stringify(store.state.variants));
    store.swap();

    expect(store.state.variants).toEqual({ a: b, b: a });
    expect(store.font("a").id).toBe(LATO.id);
  });

  it("doesn't swap with B off screen or a font on its way", async () => {
    const { store, google } = await openStore();

    expect(store.swappable).toBe(false);

    store.setCompare("split");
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

    store.separateFont();

    expect(store.state.compare).toBe("split");
    expect(store.isLinked(FONT_KEY)).toBe(false);
  });
});

describe("CompareStore with a static family", () => {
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

describe("CompareStore loading fonts", () => {
  it("keeps the old font on screen until the new one is here", async () => {
    const { store, google } = await openStore();

    const picked = store.pickFont("a", LATO.id);

    expect(store.loadingName("a")).toBe("Lato");
    expect(store.font("a").id).toBe(DEFAULT_FONT_ID);

    google.release();
    await picked;

    expect(store.loadingName("a")).toBeUndefined();
    expect(store.font("a").id).toBe(LATO.id);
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

    store.setLinked(FONT_KEY, false);
    await store.pickFont("b", LATO.id);

    expect(memory.holds(LATO.id)).toBe(true);
    expect(memory.holds(DEFAULT_FONT_ID)).toBe(true);

    await store.pickFont("b", LITERATA.id);

    expect(memory.holds(LATO.id)).toBe(false);
    expect(store.font("b").id).toBe(LITERATA.id);

    // Back again: loaded anew, since nothing kept it
    const loads = google.loads;
    await store.pickFont("b", LATO.id);

    expect(google.loads).toBe(loads + 1);
    expect(store.font("b").id).toBe(LATO.id);
  });

  it("lets go of a font whose load failed", async () => {
    const { store, google, memory } = await openStore();
    google.release();

    await store.pickFont("a", BROKEN.id);

    expect(memory.holds(BROKEN.id)).toBe(false);
  });

  it("opens a font as B with the comparison on", async () => {
    const store = await freshStore();

    await store.openFont("b", LATO.id);

    expect(store.comparing).toBe(true);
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

    // Not here yet: the default font stands in, the values wait
    expect(store.font("a").id).toBe(DEFAULT_FONT_ID);
    expect(store.loadingName("a")).toBe("Lato");

    google.release();
    await store.restored;

    expect(store.font("a").id).toBe(LATO.id);
    expect(store.state.variants.a.axes).toEqual({ wght: 700, ital: 1 });
  });

  it("falls back to the default font when a saved one is gone", async () => {
    const saved = await savedAfter(() => {});
    saved.variants.a.fontId = "user:gone.ttf";

    const { store } = await openStore(saved);
    await store.restored;

    expect(store.state.variants.a.fontId).toBe(DEFAULT_FONT_ID);
    expect(store.notice).toEqual({
      text:
        "Couldn't load gone.ttf. It is gone from the catalog: a font " +
        "loaded from a file lasts for one session.",
      failed: true,
    });
  });
});
