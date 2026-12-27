import { describe, expect, it } from "vitest";

import {
  Catalog,
  type Family,
  FontDb,
  type Query,
  type Rating,
  UNCLASSED,
  UNKNOWN,
  UserData,
} from "../../src/catalog";
import { dbSnapshot, FakeSource, family } from "./fixtures";

const WGHT = { tag: "wght", min: 100, default: 400, max: 900 };

const GOOGLE = [
  family("google", "Inter", { category: "sans", axes: [WGHT], popularity: 5 }),
  family("google", "Roboto Mono", {
    category: "mono",
    axes: [WGHT],
    popularity: 20,
  }),
  family("google", "Lato", { category: "sans", popularity: 9 }),
  family("google", "Caacupé One", { category: "display", popularity: 900 }),
  family("google", "IBM Plex Mono", { category: "mono", popularity: 40 }),
];

// Roboto Mono and Lato are classed, Caacupé One is still open
const DB = new FontDb(
  dbSnapshot([
    { n: "Inter", c: "neo-grotesque" },
    { n: "Roboto Mono", c: "neo-grotesque" },
    { n: "Lato", c: "humanist-sans" },
    { n: "Caacupé One" },
    { n: "Ubuntu", c: "humanist-sans" },
  ]),
);

const REGISTRY = [
  family("registry", "Inter", {
    category: "sans",
    axes: [WGHT],
    replaces: ["google:inter"],
  }),
  family("registry", "Monaspace Neon", { category: "mono", axes: [WGHT] }),
];

const SYSTEM = [
  family("system", "Ubuntu", { axes: [WGHT] }),
  family("system", "Noto Sans CJK JP", { axes: undefined }),
];

async function memoryUserData(): Promise<UserData> {
  return UserData.open({ read: async () => null, write: async () => {} });
}

async function buildCatalog(userData?: UserData): Promise<Catalog> {
  const catalog = new Catalog(
    [
      new FakeSource("registry", REGISTRY),
      new FakeSource("google", GOOGLE),
      new FakeSource("system", SYSTEM),
    ],
    userData,
    DB,
  );
  await catalog.refresh();

  return catalog;
}

const ids = (families: Family[]): string[] => families.map(({ id }) => id);

describe("merging", () => {
  it("lists every source, sorted by name", async () => {
    const catalog = await buildCatalog();

    expect(ids(catalog.search())).toEqual([
      "google:caacupe-one",
      "google:ibm-plex-mono",
      "registry:inter",
      "google:lato",
      "registry:monaspace-neon",
      "system:noto-sans-cjk-jp",
      "google:roboto-mono",
      "system:ubuntu",
    ]);
  });

  it("hides a replaced family but keeps it loadable", async () => {
    const catalog = await buildCatalog();

    expect(catalog.get("google:inter")?.replacedBy).toBe("registry:inter");
    expect(ids(catalog.search({ text: "inter" }))).toEqual(["registry:inter"]);

    const both = catalog.search({ text: "inter", includeReplaced: true });
    expect(ids(both)).toEqual(["registry:inter", "google:inter"]);

    expect((await catalog.load("google:inter")).family).toBe(
      "css-google:inter",
    );
  });

  it("ignores a replacement of a family nobody lists", async () => {
    const registry = new FakeSource("registry", [
      family("registry", "Inter", { replaces: ["adobe:inter"] }),
    ]);
    const catalog = new Catalog([registry]);
    await catalog.refresh();

    expect(ids(catalog.search())).toEqual(["registry:inter"]);
  });

  it("doesn't write to the sources' records", async () => {
    await buildCatalog();

    expect(GOOGLE[0].replacedBy).toBeUndefined();
  });

  it("relists a source that says it changed", async () => {
    const user = new FakeSource("user", []);
    const catalog = new Catalog([user]);
    await catalog.refresh();

    // The first change only says the source started listing
    const relisted = new Promise<void>((done) =>
      catalog.subscribe(() => {
        if (!catalog.listing("user")) done();
      }),
    );
    user.relist([family("user", "Draft.ttf")]);
    await relisted;

    expect(ids(catalog.search())).toEqual(["user:draft-ttf"]);
  });

  it("keeps the other sources when one fails", async () => {
    const broken = new FakeSource("google", GOOGLE);
    broken.list = async () => {
      throw new Error("offline");
    };

    const catalog = new Catalog([new FakeSource("system", SYSTEM), broken]);
    await catalog.refresh();

    expect(catalog.search()).toHaveLength(SYSTEM.length);
    expect(catalog.failure("google")).toEqual(new Error("offline"));
    expect(catalog.failure("system")).toBeUndefined();
  });
});

describe("search", () => {
  it("matches words in any order, ignoring case and accents", async () => {
    const catalog = await buildCatalog();

    expect(ids(catalog.search({ text: "MONO plex" }))).toEqual([
      "google:ibm-plex-mono",
    ]);
    expect(ids(catalog.search({ text: "caacupe" }))).toEqual([
      "google:caacupe-one",
    ]);
    expect(catalog.search({ text: "zzz" })).toEqual([]);
  });

  it("puts names that start with the text first", async () => {
    const catalog = await buildCatalog();

    // Prefix, then word start, then anywhere
    expect(ids(catalog.search({ text: "mon" }))).toEqual([
      "registry:monaspace-neon",
      "google:ibm-plex-mono",
      "google:roboto-mono",
    ]);
  });

  it("puts the name that is the text before longer ones", async () => {
    const catalog = new Catalog([
      new FakeSource("google", [
        family("google", "Lato Tight", { popularity: 1 }),
        family("google", "Lato", { popularity: 9 }),
      ]),
    ]);
    await catalog.refresh();

    // Even where the longer name is the more popular one
    expect(ids(catalog.search({ text: "lato", sort: "popularity" }))).toEqual(
      ["google:lato", "google:lato-tight"],
    );
  });

  it("filters by source and class", async () => {
    const catalog = await buildCatalog();

    expect(ids(catalog.search({ sources: ["system"] }))).toEqual([
      "system:noto-sans-cjk-jp",
      "system:ubuntu",
    ]);
    expect(
      ids(catalog.search({ sources: ["google"], classes: ["humanist-sans"] })),
    ).toEqual(["google:lato"]);
  });

  it("files families without a class by their category", async () => {
    const catalog = new Catalog(
      [
        new FakeSource("google", [
          family("google", "Lato", { category: "sans" }),
          family("google", "Dosis", { category: "sans" }),
          family("google", "Domine", { category: "serif" }),
          family("google", "Lobster", { category: "display" }),
          family("google", "Kalam", { category: "handwriting" }),
          family("google", "Share Mono", { category: "mono" }),
          family("google", "Noto Emoji", { category: "sans" }),
        ]),
        new FakeSource("system", [family("system", "Ubuntu")]),
      ],
      undefined,
      new FontDb(
        dbSnapshot([
          { n: "Lato", c: "humanist-sans" },
          { n: "Dosis" },
          { n: "Noto Emoji", x: 1 },
        ]),
      ),
    );
    await catalog.refresh();

    const under = (...classes: string[]): string[] =>
      catalog.search({ classes }).map(({ name }) => name);

    // Lato has a class: it is no "other" sans
    expect(under(UNCLASSED.sans)).toEqual(["Dosis"]);
    expect(under(UNCLASSED.serif)).toEqual(["Domine"]);
    expect(under(UNCLASSED.display)).toEqual(["Lobster"]);

    // The category of a symbol font says nothing about it
    expect(under(UNKNOWN)).toEqual([
      "Kalam",
      "Noto Emoji",
      "Share Mono",
      "Ubuntu",
    ]);

    expect(under("humanist-sans", UNCLASSED.sans)).toEqual(["Dosis", "Lato"]);
  });

  it("puts every family under one choice of the class filter", async () => {
    const catalog = await buildCatalog();
    const { total, counts } = catalog.facets();

    const counted = [...counts.classes.values()].reduce((a, b) => a + b);
    expect(counted).toBe(total);

    for (const [value, n] of counts.classes) {
      expect(catalog.search({ classes: [value] }), value).toHaveLength(n);
    }
  });

  it("asks the database what is monospaced, then the category", async () => {
    const catalog = new Catalog(
      [
        new FakeSource("google", [
          family("google", "Cascadia Code", { category: "sans" }),
          family("google", "Monofett", { category: "mono" }),
          family("google", "Lato", { category: "sans" }),
        ]),
        new FakeSource("registry", [
          family("registry", "Monaspace Neon", { category: "mono" }),
        ]),
        new FakeSource("system", [family("system", "Ubuntu")]),
      ],
      undefined,
      new FontDb(
        dbSnapshot([
          { n: "Cascadia Code", c: "humanist-sans", m: 1 },
          { n: "Monofett" },
        ]),
      ),
    );
    await catalog.refresh();

    const names = (monospace: boolean, more: Query = {}): string[] =>
      catalog.search({ ...more, monospace }).map(({ name }) => name);

    expect(names(true)).toEqual(["Cascadia Code", "Monaspace Neon"]);
    expect(names(false)).toEqual(["Lato", "Monofett"]);

    // With a class too
    expect(names(true, { classes: ["humanist-sans"] })).toEqual([
      "Cascadia Code",
    ]);

    // Nothing says it of Ubuntu: counted apart
    expect(Object.fromEntries(catalog.facets().counts.monospace)).toEqual({
      monospace: 2,
      proportional: 2,
      [UNKNOWN]: 1,
    });
  });

  it("filters variable and static, leaving unknown axes out", async () => {
    const catalog = await buildCatalog();

    expect(ids(catalog.search({ variable: true }))).toEqual([
      "registry:inter",
      "registry:monaspace-neon",
      "google:roboto-mono",
      "system:ubuntu",
    ]);
    expect(ids(catalog.search({ variable: false }))).toEqual([
      "google:caacupe-one",
      "google:ibm-plex-mono",
      "google:lato",
    ]);
  });

  it("sorts by popularity, unranked families last", async () => {
    const catalog = await buildCatalog();
    const found = ids(catalog.search({ sort: "popularity" }));

    expect(found.slice(2)).toEqual([
      "google:roboto-mono",
      "google:ibm-plex-mono",
      "google:caacupe-one",
      "registry:monaspace-neon",
      "system:noto-sans-cjk-jp",
      "system:ubuntu",
    ]);
  });

  it("ranks a family as the one it replaces, when it has no rank", async () => {
    const catalog = await buildCatalog();
    const google = catalog.get("google:inter")!;

    expect(google.popularity).toBeDefined();
    expect(catalog.get("registry:inter")!.popularity).toBe(google.popularity);

    // So the registry's Inter is not left behind the ranked ones
    const ranked = catalog.search({ sort: "popularity" });
    expect(ids(ranked).slice(0, 2)).toEqual(["registry:inter", "google:lato"]);
  });

  it("filters by rating and list", async () => {
    const userData = await memoryUserData();
    const catalog = await buildCatalog(userData);

    userData.setRating("google:lato", 5);
    userData.setRating("registry:inter", 3);
    userData.setRating("system:ubuntu", 1);

    const list = userData.createList("Body text");
    userData.addToList(list.id, "registry:inter");
    userData.addToList(list.id, "google:lato");

    const rated = (min: Rating, max: Rating, more: Query = {}): string[] =>
      ids(catalog.search({ ...more, rating: { min, max } }));

    expect(rated(5, 5)).toEqual(["google:lato"]);
    expect(rated(3, 5)).toEqual(["registry:inter", "google:lato"]);
    expect(rated(1, 2)).toEqual(["system:ubuntu"]);

    // 0 is the fonts without a rating
    const all = catalog.search().length;

    expect(rated(0, 0)).toHaveLength(all - 3);
    expect(rated(0, 0)).not.toContain("google:lato");
    expect(rated(0, 5)).toHaveLength(all);

    expect(ids(catalog.search({ list: list.id }))).toEqual([
      "registry:inter",
      "google:lato",
    ]);
    expect(rated(4, 5, { list: list.id })).toEqual(["google:lato"]);
    expect(catalog.search({ list: "no-such-list" })).toEqual([]);
  });

  it("sorts by rating, unrated last, by name among equals", async () => {
    const userData = await memoryUserData();
    const catalog = await buildCatalog(userData);

    userData.setRating("system:ubuntu", 5);
    userData.setRating("google:lato", 2);
    userData.setRating("registry:inter", 5);

    const sorted = ids(catalog.search({ sort: "rating" }));
    const unrated = ids(catalog.search({ rating: { min: 0, max: 0 } }));

    expect(sorted).toEqual([
      "registry:inter",
      "system:ubuntu",
      "google:lato",
      ...unrated,
    ]);
  });

  it("filters 2,000 families fast enough for every keystroke", async () => {
    const many = Array.from({ length: 2000 }, (_, i) =>
      family("google", `Family ${i} Sans`, {
        popularity: i,
      }),
    );
    const db = new FontDb(
      dbSnapshot(
        many.map(({ name }, i) => ({ n: name, c: i % 2 ? "didone" : "slab" })),
      ),
    );
    const catalog = new Catalog(
      [new FakeSource("google", many)],
      undefined,
      db,
    );
    await catalog.refresh();

    const started = performance.now();
    for (const text of ["f", "fa", "fam", "family 1", "family 19 sans"]) {
      catalog.search({ text, classes: ["didone"], sort: "popularity" });
    }
    const perSearch = (performance.now() - started) / 5;

    // A frame is 16 ms; leave most of it to rendering
    expect(perSearch).toBeLessThan(5);
  });
});

describe("fontex-db", () => {
  it("gives families their record and class, by name", async () => {
    const catalog = await buildCatalog();

    expect(catalog.get("google:caacupe-one")).toMatchObject({
      record: "caacupe-one",
      class: undefined,
    });

    // An installed font is the family of that name
    expect(catalog.get("system:ubuntu")).toMatchObject({
      record: "ubuntu",
      class: "humanist-sans",
    });

    expect(catalog.get("registry:monaspace-neon")?.record).toBeUndefined();
  });

  it("finds the family shown for a record, not a replaced one", async () => {
    const catalog = await buildCatalog();

    expect(catalog.get("google:inter")?.record).toBe("inter");
    expect(catalog.ofRecord("inter")?.id).toBe("registry:inter");
    expect(catalog.ofRecord("helvetica")).toBeUndefined();
  });

  it("takes a curated family for the one it replaces", async () => {
    const renamed = family("registry", "Inter Upstream", {
      replaces: ["google:inter"],
    });
    const catalog = new Catalog(
      [new FakeSource("registry", [renamed]), new FakeSource("google", GOOGLE)],
      undefined,
      DB,
    );
    await catalog.refresh();

    expect(catalog.get(renamed.id)?.class).toBe("neo-grotesque");
    expect(catalog.ofRecord("inter")?.id).toBe(renamed.id);
  });

  it("prefers the first source's family of a name", async () => {
    const installed = family("system", "Lato");
    const catalog = new Catalog(
      [new FakeSource("google", GOOGLE), new FakeSource("system", [installed])],
      undefined,
      DB,
    );
    await catalog.refresh();

    expect(catalog.ofRecord("lato")?.id).toBe("google:lato");
  });
});

describe("loading", () => {
  it("loads through the family's source", async () => {
    const google = new FakeSource("google", GOOGLE);
    const catalog = new Catalog([google]);
    await catalog.refresh();

    const font = await catalog.load("google:lato");

    expect(font).toMatchObject({ id: "google:lato", label: "Lato" });
    expect(google.loads).toBe(1);
    expect(catalog.preview(GOOGLE[2]).family).toBe("preview-google:lato");
  });

  it("rejects an unknown id", async () => {
    const catalog = await buildCatalog();

    await expect(catalog.load("google:nope")).rejects.toThrow("Unknown font");
  });
});

describe("listing", () => {
  it("says which source is listing, until it has answered", async () => {
    const catalog = new Catalog([new FakeSource("google", GOOGLE)]);

    const refreshed = catalog.refresh();
    expect(catalog.listing("google")).toBe(true);

    await refreshed;
    expect(catalog.listing("google")).toBe(false);
  });

  it("waits for a listing in flight before loading from it", async () => {
    const catalog = new Catalog([new FakeSource("google", GOOGLE)]);
    void catalog.refresh();

    // Not listed yet when asked for
    const font = await catalog.load("google:lato");

    expect(font.id).toBe("google:lato");
  });
});
