import { readFileSync } from "node:fs";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  REGISTRY,
  type RegistryEntry,
  RegistrySource,
} from "../../src/catalog";
import {
  decodeSnapshot,
  type GoogleSnapshot,
} from "../../src/catalog/google-snapshot";
import { axisRanges } from "../../src/catalog/info";
import { registryFamily } from "../../src/catalog/registry";
import { readFont } from "../../src/core";
import { fakePage } from "./fixtures";

describe("registryFamily", () => {
  it("describes a variable family with an italic file", () => {
    expect(
      registryFamily({
        slug: "inter",
        name: "Inter",
        category: "sans",
        upstream: "https://example.com",
        axes: [{ tag: "wght", min: 300, default: 400, max: 700 }],
        faces: [
          { url: "https://example.com/roman.woff2" },
          { url: "https://example.com/italic.woff2", italic: true },
        ],
        replaces: ["google:inter"],
      }),
    ).toMatchObject({
      id: "registry:inter",
      source: "registry",
      name: "Inter",
      category: "sans",
      axes: [{ tag: "wght", min: 300, default: 400, max: 700 }],
      weights: [300, 400, 500, 600, 700],
      italics: [300, 400, 500, 600, 700],
      replaces: ["google:inter"],
    });
  });

  it("describes a static family by its faces", () => {
    expect(
      registryFamily({
        slug: "plain",
        name: "Plain",
        upstream: "https://example.com",
        faces: [
          { url: "https://example.com/bold.ttf", weight: 700 },
          { url: "https://example.com/regular.ttf" },
          { url: "https://example.com/italic.ttf", italic: true },
        ],
      }),
    ).toMatchObject({ axes: [], weights: [400, 700], italics: [400] });
  });
});

describe("REGISTRY", () => {
  const snapshot = JSON.parse(
    readFileSync("src/catalog/google-fonts.json", "utf8"),
  ) as GoogleSnapshot;
  const googleIds = new Set(decodeSnapshot(snapshot).map(({ id }) => id));

  it("lists each entry once", async () => {
    const families = await new RegistrySource().list();

    expect(families).toHaveLength(REGISTRY.length);
    expect(new Set(families.map(({ id }) => id)).size).toBe(families.length);
  });

  it.each(REGISTRY)("$name is well-formed", (entry) => {
    expect(entry.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(entry.faces.length).toBeGreaterThan(0);

    for (const face of entry.faces) {
      expect(face.url).toMatch(/^https:\/\/\S+\.(ttf|otf|woff2?)(\?\S*)?$/);
    }

    // A replacement that points at nothing is a typo
    for (const id of entry.replaces ?? []) expect(googleIds).toContain(id);
  });
});

// Needs the network: `npm run check:registry`
describe.runIf(process.env.FONTEX_LIVE)("REGISTRY files", () => {
  const faces = REGISTRY.flatMap((entry) =>
    entry.faces.map((face) => ({ entry, face, name: entry.name })),
  );

  it.each(faces)("$name: $face.url", async ({ entry, face }) => {
    // What a browser sends for a font on another origin
    const response = await fetch(face.url, {
      headers: { Origin: "http://localhost:5173" },
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("access-control-allow-origin")).toBe("*");

    const { axes } = await readFont(await response.arrayBuffer());

    expect(axisRanges(axes)).toEqual(entry.axes ?? []);
  });
});

describe("RegistrySource.preview", () => {
  afterEach(() => vi.unstubAllGlobals());

  const entry = {
    slug: "draft",
    name: "Draft",
    faces: [{ url: "https://fonts.test/Draft.woff2" }],
  } as RegistryEntry;

  it("is loading until its faces are on the page, then ready", async () => {
    const page = fakePage();
    const source = new RegistrySource([entry]);
    const draft = registryFamily(entry);

    expect(source.preview(draft, "Draft", false)).toEqual({
      family: "fontex-registry-draft-preview",
      state: "loading",
    });
    expect(page.size).toBe(0);

    // A row asks while it is drawn: the page must not change under it
    expect(source.preview(draft).state).toBe("loading");
    expect(page.size).toBe(0);
    await Promise.resolve();

    // Registered: the page tells whether the file has come
    expect(page.size).toBe(1);
    expect(source.preview(draft).state).toBe("ready");
  });
});
