import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  type Ancestor,
  FontCache,
  FontDb,
  TREE_DEPTH,
} from "../../src/catalog";
import type {
  DbSnapshot,
  SnapshotLink,
  SnapshotOutside,
} from "../../src/catalog/db-snapshot";
import { decodeSnapshot } from "../../src/catalog/google-snapshot";
import { dbSnapshot, FakeCacheStorage } from "./fixtures";

/** A link to a record, backed by a page. */
const link = (id: string, relation: SnapshotLink["r"] = "i"): SnapshotLink => ({
  i: id,
  r: relation,
  u: `https://example.test/${id}`,
});

/** An outside typeface with links to others. */
const outside = (name: string, ...ids: string[]): SnapshotOutside => ({
  n: name,
  ...(ids.length > 0 && { f: ids.map((id) => link(id)) }),
});

/** A tree as nested names, e.g. `B(C D)`. */
const shape = (ancestors: Ancestor[]): string =>
  ancestors
    .map(({ name, from }) => (from.length ? `${name}(${shape(from)})` : name))
    .join(" ");

/** The tree of family `A` over typefaces outside. */
const treeOf = (links: string[], beyond: SnapshotOutside[]): string =>
  shape(
    new FontDb(
      dbSnapshot([{ n: "A", f: links.map((id) => link(id)) }], {
        outside: beyond,
      }),
    ).tree("a"),
  );

describe("records", () => {
  const db = new FontDb(
    dbSnapshot(
      [
        { n: "Caacupé One", c: "script" },
        { n: "Renamed Sans", i: "first-name", c: "humanist-sans" },
        { n: "Cutive Mono", c: "slab", s: "typewriter", m: 1 },
        { n: "Noto Emoji", x: 1 },
        { n: "Abel" },
      ],
      { outside: [{ n: "Arial" }] },
    ),
  );

  it("are found by name, whatever its case and accents", () => {
    expect(db.find("Caacupé One")).toBe("caacupe-one");
    expect(db.find("caacupe one")).toBe("caacupe-one");
    expect(db.find("Caacupé")).toBeUndefined();
    expect(db.find("微软雅黑")).toBeUndefined();
  });

  it("keep their id through a rename", () => {
    expect(db.find("Renamed Sans")).toBe("first-name");
    expect(db.facts("first-name").class).toBe("humanist-sans");
  });

  it("have a class and a finer style where they are settled", () => {
    expect(db.facts("cutive-mono").class).toBe("slab");
    expect(db.subStyleOf("cutive-mono")).toBe("Typewriter");

    expect(db.subStyleOf("caacupe-one")).toBeUndefined();
    expect(db.facts("abel").class).toBeUndefined();
  });

  it("say what is monospaced, and what is symbols", () => {
    expect(db.facts("cutive-mono")).toMatchObject({
      monospaced: true,
      symbols: false,
    });
    expect(db.facts("noto-emoji").symbols).toBe(true);
    expect(db.facts("abel").monospaced).toBe(false);

    // Of a typeface outside nothing was measured: not even a no
    expect(db.facts("arial")).toEqual({});
    expect(db.facts("no-such-record")).toEqual({});
  });
});

describe("notes", () => {
  const db = new FontDb(
    dbSnapshot(
      [
        { n: "Arimo", t: "A stand-in for Arial", w: 0, k: ["arial", "roboto"] },
        { n: "Roboto" },
        { n: "Lone", t: "One of a kind", w: 0, k: [{ n: "Lost Type" }] },
      ],
      { outside: [{ n: "Arial", y: 1982 }] },
    ),
  );

  it("say who wrote them, and what is similar", () => {
    expect(db.note("arimo")).toMatchObject({
      summary: "A stand-in for Arial",
      writer: "Opus 5.6",
      written: "2026-12-27",
      similar: [
        { name: "Arial", record: "arial", year: 1982 },
        { name: "Roboto", record: "roboto" },
      ],
    });
  });

  it("may name a typeface there is no record of", () => {
    expect(db.note("lone")?.similar).toEqual([{ name: "Lost Type" }]);
  });

  it("are missing where nobody wrote one", () => {
    expect(db.note("roboto")).toBeUndefined();
    expect(db.note("arial")).toBeUndefined();
  });
});

describe("the family tree", () => {
  it("follows predecessors up, with their facts", () => {
    const db = new FontDb(
      dbSnapshot([
        { n: "Share Tech", f: [link("share", "b")] },
        { n: "Share" },
      ]),
    );

    expect(db.tree("share-tech")).toMatchObject([
      {
        name: "Share",
        record: "share",
        relation: "based-on",
        source: "https://example.test/share",
        from: [],
      },
    ]);
    expect(db.tree("share")).toEqual([]);
  });

  it("dates typefaces outside, estimates marked", () => {
    const db = new FontDb(
      dbSnapshot([{ n: "Cormorant", f: [link("garamond")] }], {
        outside: [{ n: "Garamond", y: 1549, a: 1 }],
      }),
    );

    expect(db.tree("cormorant")).toMatchObject([
      { relation: "inspired-by", year: 1549, circa: true },
    ]);
  });

  it("explains a typeface once, where it is closest", () => {
    // As Inter: from San Francisco, and from Helvetica both ways
    const beyond = [
      outside("S", "h", "d"),
      outside("H", "z"),
      outside("D"),
      outside("Z"),
    ];

    expect(treeOf(["s", "h"], beyond)).toBe("S(H D) H(Z)");
  });

  it("never comes back to where it was", () => {
    expect(treeOf(["a"], [])).toBe("");
    expect(treeOf(["b"], [outside("B", "a")])).toBe("B");
    expect(treeOf(["b"], [outside("B", "c"), outside("C", "b", "a")])).toBe(
      "B(C)",
    );
  });

  it("stops after a few steps", () => {
    const names = [..."BCDEFGH"];
    const chain = names.map((name, i) =>
      outside(name, ...names.slice(i + 1, i + 2).map((n) => n.toLowerCase())),
    );

    expect(TREE_DEPTH).toBe(4);
    expect(treeOf(["b"], chain)).toBe("B(C(D(E)))");
  });
});

describe("the text of a note", () => {
  const TOML = `
id = "inter"
origin = """
Begun by Rasmus Andersson
in 2016."""
look = "A large lowercase."
use = "Interfaces."
avoid = "Narrow columns."

[[similar]]
name = "Roboto"
id = "roboto"
differs = """
narrower, a more
closed c"""

[[similar]]
name = "Helvetica"
source = "https://example.test/"
`;

  const URL_OF_INTER =
    "https://cdn.jsdelivr.net/gh/keyclicker/fontex-db@c0ffee/notes/inter.toml";

  /** A database with a scripted network; `storage` outlives it. */
  function open(storage = new FakeCacheStorage(), commit = "c0ffee") {
    const net = { online: true, requests: [] as string[] };

    const files = new FontCache(storage, {
      fetch: (async (url: string) => {
        net.requests.push(url);
        if (!net.online) throw new TypeError("Failed to fetch");

        return new Response(TOML);
      }) as typeof fetch,
    });

    const snapshot = dbSnapshot([{ n: "Inter" }], { commit });

    return { db: new FontDb(snapshot, files), net };
  }

  it("comes from the snapshot's own commit, once", async () => {
    const { db, net } = open();

    const [text, again] = await Promise.all([
      db.read("inter"),
      db.read("inter"),
    ]);

    expect(net.requests).toEqual([URL_OF_INTER]);
    expect(again).toBe(text);

    // Wrapped by hand in the file: a line break is a space
    expect(text.origin).toBe("Begun by Rasmus Andersson in 2016.");
    expect(text.similar.get("Roboto")?.differs).toBe(
      "narrower, a more closed c",
    );
    expect(text.similar.get("Helvetica")).toEqual({
      differs: undefined,
      source: "https://example.test/",
    });
  });

  it("needs no network once it was read", async () => {
    const storage = new FakeCacheStorage();
    await open(storage).db.read("inter");

    const { db, net } = open(storage);
    net.online = false;

    expect((await db.read("inter")).look).toBe("A large lowercase.");
    expect(net.requests).toEqual([]);
  });

  it("is fetched anew after a sync, and after it is forgotten", async () => {
    const storage = new FakeCacheStorage();
    await open(storage).db.read("inter");

    const synced = open(storage, "decade");
    await synced.db.read("inter");
    expect(synced.net.requests).toHaveLength(1);

    await synced.db.forget();
    expect(storage.families.size).toBe(0);
  });

  it("fails without a network, and can be asked for again", async () => {
    const { db, net } = open();

    net.online = false;
    await expect(db.read("inter")).rejects.toThrow();

    net.online = true;
    expect((await db.read("inter")).use).toBe("Interfaces.");
  });
});

describe("fontex-db.json", () => {
  const file = readFileSync("src/catalog/fontex-db.json", "utf8");
  const snapshot = JSON.parse(file) as DbSnapshot;
  const db = new FontDb(snapshot);

  const google = decodeSnapshot(
    JSON.parse(readFileSync("src/catalog/google-fonts.json", "utf8")),
  );
  const records = [...snapshot.families, ...snapshot.outside].map(
    ({ n }) => db.find(n)!,
  );

  it("names the commit it was taken from", () => {
    expect(snapshot.commit).toMatch(/^[0-9a-f]{40}$/);
  });

  it("holds every record under its own id", () => {
    expect(new Set(records).size).toBe(records.length);
  });

  it("knows the Google families", () => {
    const unknown = google.filter(({ name }) => !db.find(name));

    // The two are synced apart: a few new families may be missing
    expect(unknown.length).toBeLessThan(google.length * 0.02);
  });

  it("gives families classes the filter lists", () => {
    const known = new Set(db.classes.map(({ id }) => id));
    const used = new Set(snapshot.families.flatMap(({ c }) => c ?? []));

    expect(used).toEqual(known);
  });

  it("links only to typefaces it has", () => {
    const known = new Set(records);

    for (const { n, f, k } of [...snapshot.families, ...snapshot.outside].map(
      (row) => ({ k: undefined, ...row }),
    )) {
      const ids = (k ?? []).filter((one) => typeof one === "string");

      for (const id of [...(f ?? []).map(({ i }) => i), ...ids]) {
        expect(known, `${n} → ${id}`).toContain(id);
      }
    }
  });

  it("traces Inter back to Akzidenz-Grotesk", () => {
    expect(shape(db.tree("inter"))).toBe(
      "San Francisco(Helvetica FF DIN(DIN 1451)) Helvetica(Akzidenz-Grotesk)",
    );
  });
});
