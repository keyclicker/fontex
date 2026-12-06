import { describe, expect, it } from "vitest";

import {
  axisKey,
  CompareStore,
  FONT_KEY,
  PANEL_LIMITS,
  SIZE_KEY,
  SIZE_LIMITS,
} from "../src/compare/compare.svelte";
import { FontLibrary } from "../src/fonts/library";

const INTER = "bundled:inter";
const LITERATA = "bundled:literata";

const WGHT = axisKey("wght");
const OPSZ = axisKey("opsz");

/** A store on the bundled fonts, with nothing saved. */
function freshStore(): CompareStore {
  return new CompareStore(new FontLibrary(), null);
}

describe("CompareStore", () => {
  it("starts both variants on the first font, at its axis defaults", () => {
    const { state } = freshStore();

    for (const variant of [state.variants.a, state.variants.b]) {
      expect(variant.fontId).toBe(INTER);
      expect(variant.axes).toEqual({ opsz: 14, wght: 400 });
    }
  });

  it("writes a linked knob to both variants", () => {
    const store = freshStore();

    store.setAxis("a", "wght", 650);
    store.setSize("b", 40);

    expect(store.state.variants.a.axes.wght).toBe(650);
    expect(store.state.variants.b.axes.wght).toBe(650);
    expect(store.state.variants.a.size).toBe(40);
  });

  it("writes an unlinked knob to one variant", () => {
    const store = freshStore();

    store.setLinked(WGHT, false);
    store.setAxis("b", "wght", 650);

    expect(store.state.variants.a.axes.wght).toBe(400);
    expect(store.state.variants.b.axes.wght).toBe(650);
  });

  it("copies A onto B when a knob is linked again", () => {
    const store = freshStore();

    store.setLinked(SIZE_KEY, false);
    store.setSize("b", 96);
    store.setLinked(SIZE_KEY, true);

    expect(store.state.variants.b.size).toBe(store.state.variants.a.size);
  });

  it("keeps values inside the knob's range", () => {
    const store = freshStore();

    store.setAxis("a", "wght", 5000);
    store.setSize("a", 0);

    expect(store.state.variants.a.axes.wght).toBe(900);
    expect(store.state.variants.a.size).toBe(SIZE_LIMITS.min);
  });

  it("clamps a linked axis to each variant's own font", () => {
    const store = freshStore();

    store.setLinked(FONT_KEY, false);
    store.setFont("b", LITERATA);
    store.setAxis("a", "wght", 100);

    // Inter goes down to 100, Literata stops at 200
    expect(store.state.variants.a.axes.wght).toBe(100);
    expect(store.state.variants.b.axes.wght).toBe(200);
  });

  it("refits the axes when the font changes", () => {
    const store = freshStore();

    store.setAxis("a", "opsz", 14);
    store.setFont("a", LITERATA);

    // Literata's `opsz` runs 7 to 72: 14 survives, on both variants
    expect(store.state.variants.b.fontId).toBe(LITERATA);
    expect(store.state.variants.a.axes).toEqual({ opsz: 14, wght: 400 });
  });

  it("falls back to the first font for an unknown id", () => {
    const store = freshStore();

    store.setFont("a", "file:gone.ttf");

    expect(store.state.variants.a.fontId).toBe(INTER);
  });

  it("derives auto optical size from the font size", () => {
    const store = freshStore();

    // A starts on auto, B on the axis default
    expect(store.usesAutoOpsz("a")).toBe(true);
    expect(store.usesAutoOpsz("b")).toBe(false);

    store.setSize("a", 20);
    expect(store.axisValue("a", "opsz")).toBe(20);

    store.setSize("a", 200);
    expect(store.axisValue("a", "opsz")).toBe(32);
  });

  it("links auto optical size along with the axis", () => {
    const store = freshStore();

    store.setLinked(OPSZ, true);
    expect(store.usesAutoOpsz("b")).toBe(true);

    store.setAutoOpsz("a", false);
    expect(store.usesAutoOpsz("b")).toBe(false);
  });

  it("lists the axes of the fonts on screen", () => {
    const store = freshStore();

    expect(store.visible).toEqual(["a"]);
    expect(store.axisTags).toEqual(["opsz", "wght"]);

    store.setCompare("overlay");
    store.setOverlay("flip");

    expect(store.visible).toEqual(["a", "b"]);
    expect(store.view).toBe("flip");
  });

  it("rounds and clamps the panel width", () => {
    const store = freshStore();

    store.setPanelWidth(320.6);
    expect(store.state.panelWidth).toBe(321);

    store.setPanelWidth(10_000);
    expect(store.state.panelWidth).toBe(PANEL_LIMITS.max);
  });
});
