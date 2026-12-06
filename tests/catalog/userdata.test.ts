import { describe, expect, it } from "vitest";

import { type DocumentStorage, UserData } from "../../src/catalog";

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

    expect(userData.verdict("google:inter")).toBeUndefined();
    expect(userData.note("google:inter")).toBe("");
    expect(userData.lists()).toEqual([]);
  });

  it("keeps verdicts and notes across sessions", async () => {
    const storage = new FakeStorage();
    const first = await UserData.open(storage);

    first.setVerdict("google:inter", "liked");
    first.setVerdict("google:lato", "disliked");
    first.setNote("google:inter", "Too neutral for headlines?");
    await first.saved();

    const second = await UserData.open(storage);

    expect(second.verdict("google:inter")).toBe("liked");
    expect(second.verdict("google:lato")).toBe("disliked");
    expect(second.note("google:inter")).toBe("Too neutral for headlines?");
  });

  it("clears a verdict and a note", async () => {
    const storage = new FakeStorage();
    const userData = await UserData.open(storage);

    userData.setVerdict("google:inter", "liked");
    userData.setNote("google:inter", "Nice");
    userData.setVerdict("google:inter", undefined);
    userData.setNote("google:inter", "");
    await userData.saved();

    expect(userData.verdict("google:inter")).toBeUndefined();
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

  it("holds on to liked and listed fonts, nothing else", async () => {
    const userData = await UserData.open(new FakeStorage());
    const body = userData.createList("Body text");

    userData.setVerdict("google:inter", "liked");
    userData.setVerdict("google:lato", "disliked");
    userData.setNote("google:abel", "Maybe");
    userData.addToList(body.id, "google:lora");

    expect([...userData.kept()].sort()).toEqual([
      "google:inter",
      "google:lora",
    ]);

    userData.setVerdict("google:inter", undefined);
    userData.deleteList(body.id);

    expect(userData.kept().size).toBe(0);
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

    userData.setVerdict("google:inter", "liked");
    userData.setNote("google:inter", "Nice");
    userData.createList("Body text");
    await userData.saved();

    expect(heard).toBe(3);
    expect(storage.writes).toBe(1);

    unsubscribe();
    userData.setVerdict("google:lato", "liked");
    await userData.saved();

    expect(heard).toBe(3);
    expect(storage.writes).toBe(2);
  });

  it("writes a versioned document", async () => {
    const storage = new FakeStorage();
    const userData = await UserData.open(storage);

    userData.setVerdict("google:inter", "liked");
    await userData.saved();

    expect(JSON.parse(storage.document ?? "")).toEqual({
      version: 1,
      fonts: { "google:inter": { verdict: "liked" } },
      lists: [],
    });
  });

  it.each([
    ["broken JSON", "{not json"],
    ["a non-object", "42"],
    ["null", "null"],
    ["wrong field types", '{"version":1,"fonts":[],"lists":{}}'],
  ])("starts empty from %s", async (_what, document) => {
    const userData = await UserData.open(new FakeStorage(document));

    expect(userData.lists()).toEqual([]);
    expect(userData.verdict("google:inter")).toBeUndefined();
  });

  it("salvages the well-formed parts of a damaged document", async () => {
    const document = JSON.stringify({
      version: 1,
      fonts: {
        "google:inter": { verdict: "liked", note: 7 },
        "google:lato": { verdict: "adored", note: "Warm" },
        "google:abel": "liked",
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

    expect(userData.verdict("google:inter")).toBe("liked");
    expect(userData.note("google:inter")).toBe("");
    expect(userData.verdict("google:lato")).toBeUndefined();
    expect(userData.note("google:lato")).toBe("Warm");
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

    userData.setVerdict("google:inter", "liked");
    await userData.saved();

    expect(userData.verdict("google:inter")).toBe("liked");
  });
});
