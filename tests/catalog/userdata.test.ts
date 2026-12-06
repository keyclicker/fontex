import { describe, expect, it } from "vitest";

import {
  type DocumentStorage,
  isHighRating,
  isLowRating,
  RATINGS,
  UserData,
} from "../../src/catalog";

/** In-memory storage that remembers what was written. */
class FakeStorage implements DocumentStorage {
  writes = 0;

  constructor(public document: string | null = null) {}

  async read(): Promise<string | null> {
    return this.document;
  }

  async write(document: string): Promise<void> {
    this.writes++;
    this.document = document;
  }
}

describe("UserData", () => {
  it("starts empty", async () => {
    const userData = await UserData.open(new FakeStorage());

    expect(userData.rating("google:inter")).toBe(0);
    expect(userData.note("google:inter")).toBe("");
    expect(userData.lists()).toEqual([]);
  });

  it("keeps ratings and notes across sessions", async () => {
    const storage = new FakeStorage();
    const first = await UserData.open(storage);

    first.setRating("google:inter", 5);
    first.setRating("google:lato", 1);
    first.setNote("google:inter", "Too neutral for headlines?");
    await first.saved();

    const second = await UserData.open(storage);

    expect(second.rating("google:inter")).toBe(5);
    expect(second.rating("google:lato")).toBe(1);
    expect(second.note("google:inter")).toBe("Too neutral for headlines?");
  });

  it("clears a rating and a note", async () => {
    const storage = new FakeStorage();
    const userData = await UserData.open(storage);

    userData.setRating("google:inter", 4);
    userData.setNote("google:inter", "Nice");
    userData.setRating("google:inter", 0);
    userData.setNote("google:inter", "");
    await userData.saved();

    expect(userData.rating("google:inter")).toBe(0);
    expect(JSON.parse(storage.document ?? "").fonts).toEqual({});
  });

  it("manages lists", async () => {
    const storage = new FakeStorage();
    const userData = await UserData.open(storage);

    const body = userData.createList("Body text");
    const code = userData.createList("Code");

    userData.addToList(body.id, "google:inter");
    userData.addToList(body.id, "google:lato");
    userData.addToList(body.id, "google:inter");
    userData.addToList(code.id, "google:inter");
    userData.removeFromList(body.id, "google:lato");
    userData.renameList(code.id, "Monospace");

    expect(userData.list(body.id)?.fonts).toEqual(["google:inter"]);
    expect(userData.inList(body.id, "google:inter")).toBe(true);
    expect(userData.inList(body.id, "google:lato")).toBe(false);
    expect(userData.listsOf("google:inter").map(({ name }) => name)).toEqual([
      "Body text",
      "Monospace",
    ]);

    userData.deleteList(body.id);
    await userData.saved();

    const reopened = await UserData.open(storage);

    expect(reopened.lists()).toEqual([
      { id: code.id, name: "Monospace", fonts: ["google:inter"] },
    ]);
  });

  it("holds on to fonts with three stars or more, or listed", async () => {
    const userData = await UserData.open(new FakeStorage());
    const body = userData.createList("Body text");

    userData.setRating("google:inter", 5);
    userData.setRating("google:bitter", 3);
    userData.setRating("google:lato", 2);
    userData.setRating("google:oswald", 1);
    userData.setNote("google:abel", "Maybe");
    userData.addToList(body.id, "google:lora");

    expect([...userData.kept()].sort()).toEqual([
      "google:bitter",
      "google:inter",
      "google:lora",
    ]);

    // A listed font is kept whatever its rating
    userData.setRating("google:lora", 1);
    expect(userData.kept().has("google:lora")).toBe(true);

    userData.setRating("google:inter", 0);
    userData.setRating("google:bitter", 2);
    userData.deleteList(body.id);

    expect(userData.kept().size).toBe(0);
  });

  it("tells high ratings from low ones, leaving unrated out of both", () => {
    const high = ([0, ...RATINGS] as const).filter(isHighRating);
    const low = ([0, ...RATINGS] as const).filter(isLowRating);

    expect(high).toEqual([3, 4, 5]);
    expect(low).toEqual([1, 2]);
  });

  it("ignores writes to a list that doesn't exist", async () => {
    const userData = await UserData.open(new FakeStorage());

    userData.addToList("nope", "google:inter");
    userData.renameList("nope", "Still nope");
    userData.deleteList("nope");

    expect(userData.lists()).toEqual([]);
  });

  it("notifies on every change and saves once per burst", async () => {
    const storage = new FakeStorage();
    const userData = await UserData.open(storage);

    let heard = 0;
    const unsubscribe = userData.subscribe(() => heard++);

    userData.setRating("google:inter", 4);
    userData.setNote("google:inter", "Nice");
    userData.createList("Body text");
    await userData.saved();

    expect(heard).toBe(3);
    expect(storage.writes).toBe(1);

    unsubscribe();
    userData.setRating("google:lato", 4);
    await userData.saved();

    expect(heard).toBe(3);
    expect(storage.writes).toBe(2);
  });

  it("writes a versioned document", async () => {
    const storage = new FakeStorage();
    const userData = await UserData.open(storage);

    userData.setRating("google:inter", 4);
    await userData.saved();

    expect(JSON.parse(storage.document ?? "")).toEqual({
      version: 2,
      fonts: { "google:inter": { rating: 4 } },
      lists: [],
    });
  });

  it.each([
    ["broken JSON", "{not json"],
    ["a non-object", "42"],
    ["null", "null"],
    ["wrong field types", '{"version":2,"fonts":[],"lists":{}}'],
  ])("starts empty from %s", async (_what, document) => {
    const userData = await UserData.open(new FakeStorage(document));

    expect(userData.lists()).toEqual([]);
    expect(userData.rating("google:inter")).toBe(0);
  });

  it("salvages the well-formed parts of a damaged document", async () => {
    const document = JSON.stringify({
      version: 2,
      fonts: {
        "google:inter": { rating: 4, note: 7 },
        "google:lato": { rating: 6, note: "Warm" },
        "google:lora": { rating: "5" },
        "google:bitter": { rating: 2.5 },
        "google:abel": 4,
      },
      lists: [
        { id: "a", name: "Body", fonts: ["google:inter", 3, "google:inter"] },
        { id: "a", name: "Same id again", fonts: [] },
        { id: "b", fonts: [] },
        { id: "c", name: "No fonts field" },
        "nonsense",
      ],
    });

    const userData = await UserData.open(new FakeStorage(document));

    expect(userData.rating("google:inter")).toBe(4);
    expect(userData.note("google:inter")).toBe("");
    expect(userData.rating("google:lato")).toBe(0);
    expect(userData.note("google:lato")).toBe("Warm");
    expect(userData.rating("google:lora")).toBe(0);
    expect(userData.rating("google:bitter")).toBe(0);
    expect(userData.rating("google:abel")).toBe(0);
    expect(userData.lists()).toEqual([
      { id: "a", name: "Body", fonts: ["google:inter"] },
      { id: "c", name: "No fonts field", fonts: [] },
    ]);
  });

  it("survives storage that throws", async () => {
    const userData = await UserData.open({
      read: async () => {
        throw new Error("blocked");
      },
      write: async () => {
        throw new Error("full");
      },
    });

    userData.setRating("google:inter", 4);
    await userData.saved();

    expect(userData.rating("google:inter")).toBe(4);
  });
});

// A document of version 1 held a verdict where the rating is now
describe("UserData, from a version 1 document", () => {
  const lists = [
    { id: "a", name: "Body text", fonts: ["google:lato", "google:lora"] },
    { id: "b", name: "Empty", fonts: [] },
  ];

  const stored = JSON.stringify({
    version: 1,
    fonts: {
      "google:inter": { verdict: "liked", note: "Too neutral?" },
      "google:lato": { verdict: "disliked" },
      "google:abel": { note: "Maybe for captions" },
      "google:lora": { verdict: "adored" },
      "google:bitter": { verdict: "toString", rating: 5 },
    },
    lists,
  });

  it("turns liked into four stars and disliked into one", async () => {
    const userData = await UserData.open(new FakeStorage(stored));

    expect(userData.rating("google:inter")).toBe(4);
    expect(userData.rating("google:lato")).toBe(1);
  });

  it("gives no rating for anything else", async () => {
    const userData = await UserData.open(new FakeStorage(stored));

    expect(userData.rating("google:abel")).toBe(0);
    expect(userData.rating("google:lora")).toBe(0);
    expect(userData.rating("google:bitter")).toBe(0);
  });

  it("leaves notes and lists as they were", async () => {
    const userData = await UserData.open(new FakeStorage(stored));

    expect(userData.note("google:inter")).toBe("Too neutral?");
    expect(userData.note("google:abel")).toBe("Maybe for captions");
    expect(userData.note("google:lato")).toBe("");
    expect(userData.lists()).toEqual(lists);
  });

  it("rewrites the document in today's shape, once", async () => {
    const storage = new FakeStorage(stored);

    const first = await UserData.open(storage);
    await first.saved();

    expect(storage.writes).toBe(1);
    expect(JSON.parse(storage.document ?? "")).toEqual({
      version: 2,
      fonts: {
        "google:inter": { rating: 4, note: "Too neutral?" },
        "google:lato": { rating: 1 },
        "google:abel": { note: "Maybe for captions" },
      },
      lists,
    });

    // Nothing to do the second time
    const second = await UserData.open(storage);
    await second.saved();

    expect(storage.writes).toBe(1);
    expect(second.rating("google:inter")).toBe(4);
  });

  it("tells nobody: a migration is no change", async () => {
    const storage = new FakeStorage(stored);
    let heard = 0;

    const userData = await UserData.open(storage);
    userData.subscribe(() => heard++);
    await userData.saved();

    expect(heard).toBe(0);
  });

  it("keeps the ratings when the rewrite fails", async () => {
    const userData = await UserData.open({
      read: async () => stored,
      write: async () => {
        throw new Error("full");
      },
    });
    await userData.saved();

    expect(userData.rating("google:inter")).toBe(4);
  });
});
