import { readFileSync } from "node:fs";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  type AxisRange,
  type DocumentStorage,
  type Family,
  FontMemory,
  SystemSource,
} from "../../src/catalog";
import {
  groupLocalFonts,
  type LocalFont,
  type LocalFontsApi,
  readFamily,
} from "../../src/catalog/system";
import { fakePage, fontFile as fontBytes } from "./fixtures";

const WGHT: AxisRange = { tag: "wght", min: 100, default: 400, max: 800 };
const WDTH: AxisRange = { tag: "wdth", min: 75, default: 100, max: 100 };

// ---------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------

/** A font file as the browser hands it out; see `fontBytes`. */
function fontFile(axes: AxisRange[], size = 0, checksum = 0): Blob {
  return new Blob([fontBytes(axes, size, checksum)]);
}

/** A file the reader gives up on: a collection cut short. */
function damagedFile(): Blob {
  return new Blob(["ttcf", new Uint8Array(64)]);
}

/**
 * The core's test collection: face 0 is the variable `Fontex Test`,
 * face 1 the static `Fontex Test CFF`.
 */
function collectionFile(): Blob {
  return new Blob([readFileSync("core/tests/fixtures/collection.ttc")]);
}

function face(family: string, style: string, file: Blob): LocalFont {
  const postscriptName = `${family}-${style}`.replaceAll(" ", "");

  return { postscriptName, family, style, blob: async () => file };
}

/** A face that counts how often its file is asked for. */
function countedFace(
  family: string,
  style: string,
  file: Blob,
  reads: { count: number },
): LocalFont {
  const counted = face(family, style, file);

  return { ...counted, blob: async () => (reads.count++, file) };
}

/** Holds one document, like a key of `localStorage`. */
function fakeStorage(): DocumentStorage & { document: string | null } {
  return {
    document: null,

    async read() {
      return this.document;
    },

    async write(document) {
      this.document = document;
    },
  };
}

function fakeApi(
  state: PermissionState,
  faces: LocalFont[] = [],
): LocalFontsApi {
  return { query: async () => faces, permission: async () => state };
}

// ---------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------

/** Group faces and keep only the family records. */
async function familiesOf(faces: LocalFont[]): Promise<Family[]> {
  return (await groupLocalFonts(faces)).map(({ family }) => family);
}

describe("groupLocalFonts", () => {
  it("groups faces into families with their weights and italics", async () => {
    const families = await familiesOf([
      face("DejaVu Sans", "Book", fontFile([], 100)),
      face("DejaVu Sans", "Bold", fontFile([], 101)),
      face("DejaVu Sans", "Bold Oblique", fontFile([], 102)),
      face("DejaVu Sans", "Condensed Bold", fontFile([], 103)),
      face("Hack", "Regular", fontFile([], 104)),
    ]);

    expect(families).toEqual([
      {
        id: "system:dejavu-sans",
        source: "system",
        name: "DejaVu Sans",
        axes: [],
        weights: [400, 700],
        italics: [700],
      },
      {
        id: "system:hack",
        source: "system",
        name: "Hack",
        axes: [],
        weights: [400],
        italics: [],
      },
    ]);
  });

  it("reads a variable family's files once, whatever its instances", async () => {
    let reads = 0;

    /** A blob that counts whole-file reads. */
    class CountedBlob extends Blob {
      override arrayBuffer(): Promise<ArrayBuffer> {
        reads++;

        return super.arrayBuffer();
      }
    }

    const roman = new CountedBlob([fontFile([WGHT, WDTH], 200)]);
    const italic = new CountedBlob([fontFile([{ ...WGHT, max: 900 }], 300)]);

    const ubuntu = await readFamily("Ubuntu Sans", [
      face("Ubuntu Sans", "Thin", roman),
      face("Ubuntu Sans", "Regular", roman),
      face("Ubuntu Sans", "ExtraBold", roman),
      face("Ubuntu Sans", "Italic", italic),
      face("Ubuntu Sans", "Bold Italic", italic),
    ]);

    expect(reads).toBe(2);

    // The wider `wght` range wins
    expect(ubuntu.family).toMatchObject({
      axes: [{ ...WGHT, max: 900 }, WDTH],
      weights: [100, 400, 800],
      italics: [400, 700],
    });
    expect(ubuntu.files).toMatchObject([
      {
        font: { postscriptName: "UbuntuSans-Thin" },
        italic: false,
        weights: [100, 400, 800],
      },
      {
        font: { postscriptName: "UbuntuSans-Italic" },
        italic: true,
        weights: [400, 700],
      },
    ]);
  });

  it("tells files of the same size apart", async () => {
    const [plain] = await familiesOf([
      face("Plain", "Bold", fontFile([], 100, 1)),
      face("Plain", "Bold Italic", fontFile([], 100, 2)),
    ]);

    expect(plain).toMatchObject({ weights: [700], italics: [700] });
  });

  it("counts italic instances of an upright file as uprights", async () => {
    const slanted = fontFile([
      WGHT,
      { tag: "slnt", min: -10, default: 0, max: 0 },
    ]);

    const [recursive] = await familiesOf([
      face("Recursive", "Regular", slanted),
      face("Recursive", "Bold Italic", slanted),
    ]);

    // No italic file: slanting is the `slnt` axis's job
    expect(recursive).toMatchObject({ weights: [400, 700], italics: [] });
  });

  it("leaves axes unknown when no file can be read", async () => {
    const [noto] = await familiesOf([
      face("Noto Sans CJK JP", "Regular", damagedFile()),
    ]);

    expect(noto.axes).toBeUndefined();
    expect(noto.weights).toEqual([400]);
  });

  it("lists the rest when a font's file can't be had", async () => {
    const locked: LocalFont = {
      ...face("Locked", "Bold", fontFile([])),
      blob: async () => {
        throw new TypeError("The font Locked-Bold could not be accessed.");
      },
    };

    const families = await familiesOf([
      face("Hack", "Regular", fontFile([], 100)),
      locked,
      face("Lato", "Regular", fontFile([], 101)),
    ]);

    expect(families.map(({ name }) => name)).toEqual([
      "Hack",
      "Locked",
      "Lato",
    ]);

    // Drawn by name, as installed: only its axes stay unknown
    expect(families[1]).toMatchObject({ axes: undefined, weights: [700] });
  });

  it("reads each face of a collection, for the family it belongs to", async () => {
    const file = collectionFile();

    const families = await familiesOf([
      {
        postscriptName: "FontexTestCFF-Bold",
        family: "Fontex Test CFF",
        style: "Bold",
        blob: async () => file,
      },
      {
        postscriptName: "FontexTest-Thin",
        family: "Fontex Test",
        style: "Thin",
        blob: async () => file,
      },
    ]);

    // Face 1 is static; face 0 has the axes
    expect(families[0]).toMatchObject({ axes: [], weights: [700] });
    expect(families[1].axes).toEqual([
      { tag: "wght", min: 100, default: 100, max: 900 },
      { tag: "opsz", min: 8, default: 14, max: 144 },
    ]);
  });

  it("reads a collection once for all of its families", async () => {
    let reads = 0;

    /** A blob that counts whole-file reads. */
    class CountedBlob extends Blob {
      override arrayBuffer(): Promise<ArrayBuffer> {
        reads++;

        return super.arrayBuffer();
      }
    }

    const file = new CountedBlob([collectionFile()]);

    await familiesOf([
      face("Fontex Test", "Thin", file),
      face("Fontex Test CFF", "Bold", file),
    ]);

    expect(reads).toBe(1);
  });

  it("asks once for a file whose faces it knows by name", async () => {
    const reads = { count: 0 };
    const file = collectionFile();

    const named = (postscriptName: string, family: string): LocalFont => ({
      ...countedFace(family, "Regular", file, reads),
      postscriptName,
    });

    const families = await familiesOf([
      named("FontexTest-Thin", "Fontex Test"),
      named("FontexTestCFF-Bold", "Fontex Test CFF"),
    ]);

    expect(reads.count).toBe(1);
    expect(families.map(({ axes }) => axes?.length)).toEqual([2, 0]);
  });

  it("reads only the families an earlier listing doesn't know", async () => {
    const reads = { count: 0 };

    const hack = countedFace("Hack", "Regular", fontFile([], 100, 1), reads);
    const lato = countedFace("Lato", "Regular", fontFile([], 100, 2), reads);
    const bold = countedFace("Lato", "Bold", fontFile([], 100, 3), reads);

    const first = await groupLocalFonts([hack, lato]);
    const known = new Map(first.map((listed) => [listed.family.name, listed]));

    expect(reads.count).toBe(2);

    // Nothing changed: nothing is read
    expect(await groupLocalFonts([hack, lato], known)).toEqual(first);
    expect(reads.count).toBe(2);

    // Lato gained a face: its files are read again, Hack's are not
    const steps: unknown[] = [];
    const [, relisted] = await groupLocalFonts(
      [hack, lato, bold],
      known,
      (progress) => steps.push(progress),
    );

    expect(reads.count).toBe(4);
    expect(relisted.family.weights).toEqual([400, 700]);
    expect(steps).toEqual([{ done: 1, total: 1 }]);
  });
});

describe("SystemSource", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is unavailable where the API doesn't exist", async () => {
    const source = new SystemSource({ permission: async () => "prompt" });

    expect(await source.status()).toBe("unavailable");
    expect(await source.connect()).toBe("unavailable");
    expect(await source.list()).toEqual([]);
  });

  it("maps the permission to a status", async () => {
    expect(await new SystemSource(fakeApi("granted")).status()).toBe("ready");
    expect(await new SystemSource(fakeApi("denied")).status()).toBe("denied");
    expect(await new SystemSource(fakeApi("prompt")).status()).toBe(
      "needs-permission",
    );
  });

  it("needs permission when the browser can't say", async () => {
    const source = new SystemSource({
      query: async () => [],
      permission: async () => {
        throw new TypeError("unknown permission");
      },
    });

    expect(await source.status()).toBe("needs-permission");
  });

  it("lists nothing, and doesn't prompt, before it is connected", async () => {
    let prompts = 0;
    const source = new SystemSource({
      query: async () => (prompts++, []),
      permission: async () => "prompt",
    });

    expect(await source.list()).toEqual([]);
    expect(prompts).toBe(0);
  });

  it("connects, announces it and lists", async () => {
    let state: PermissionState = "prompt";
    const hack = face("Hack", "Regular", fontFile([]));

    const source = new SystemSource({
      query: async () => ((state = "granted"), [hack]),
      permission: async () => state,
    });

    let announced = 0;
    source.subscribe(() => announced++);

    expect(await source.connect()).toBe("ready");
    expect(announced).toBe(1);
    expect((await source.list()).map(({ id }) => id)).toEqual(["system:hack"]);
  });

  it("reports a refused prompt without throwing", async () => {
    let state: PermissionState = "prompt";

    const source = new SystemSource({
      query: async () => {
        state = "denied";
        throw new DOMException("Blocked", "NotAllowedError");
      },
      permission: async () => state,
    });

    expect(await source.connect()).toBe("denied");
    expect(await source.list()).toEqual([]);
  });

  it("says why when the browser refuses the list", async () => {
    const source = new SystemSource({
      query: async () => {
        throw new DOMException("Page needs to be visible.", "SecurityError");
      },
      permission: async () => "granted",
    });

    await expect(source.list()).rejects.toThrow("Page needs to be visible.");
    expect(source.progress).toBeUndefined();
  });

  it("waits for a page out of sight before it asks", async () => {
    const page = Object.assign(new EventTarget(), {
      visibilityState: "hidden",
    });
    const query = vi.fn(async () => [face("Hack", "Regular", fontFile([]))]);

    vi.stubGlobal("document", page);
    vi.stubGlobal("queryLocalFonts", query);
    vi.stubGlobal("navigator", {
      permissions: { query: async () => ({ state: "granted" }) },
    });

    const source = new SystemSource(undefined, undefined, fakeStorage());
    const listing = source.list();

    await new Promise((soon) => setTimeout(soon));
    expect(query).not.toHaveBeenCalled();

    page.visibilityState = "visible";
    page.dispatchEvent(new Event("visibilitychange"));

    expect((await listing).map(({ name }) => name)).toEqual(["Hack"]);
  });

  it("renders a static family under its own name", async () => {
    const source = new SystemSource(fakeApi("granted"));
    const [dejavu] = await familiesOf([
      face("DejaVu Sans", "Book", fontFile([], 100, 1)),
      face("DejaVu Sans", "Bold", fontFile([], 100, 2)),
    ]);

    expect(await source.load(dejavu)).toEqual({
      id: "system:dejavu-sans",
      label: "DejaVu Sans",
      family: "DejaVu Sans",
      axes: [
        { tag: "wght", min: 400, default: 400, max: 700, stops: [400, 700] },
      ],
    });
    expect(source.preview(dejavu)).toEqual({
      family: "DejaVu Sans",
      state: "ready",
    });
  });

  it("keeps a family out of a passing row until it was drawn", async () => {
    const source = new SystemSource(fakeApi("granted"));
    const [hack] = await familiesOf([face("Hack", "Regular", fontFile([]))]);

    expect(source.preview(hack, "Hack", false)).toEqual({
      family: "",
      state: "loading",
    });

    source.preview(hack);
    expect(source.preview(hack, "Hack", false).family).toBe("Hack");
  });

  it("reports how far a listing has got", async () => {
    const source = new SystemSource(
      fakeApi("granted", [
        face("Hack", "Regular", fontFile([], 100, 1)),
        face("Lato", "Regular", fontFile([], 100, 2)),
      ]),
    );

    const steps: unknown[] = [];
    source.watchProgress(() => steps.push(source.progress));

    await source.list();

    expect(steps).toEqual([
      { done: 1, total: 2 },
      { done: 2, total: 2 },
      undefined,
    ]);
  });
});

describe("SystemSource.info", () => {
  it("describes the face a style draws with", async () => {
    const light = fontFile([], 100, 1);
    const bold = fontFile([WGHT], 100, 2);

    const source = new SystemSource(
      fakeApi("granted", [
        face("Plain", "Light", light),
        face("Plain", "Bold", bold),
      ]),
    );
    const [plain] = await source.list();

    const info = await source.info(plain, { italic: false, weight: 700 });

    expect(info.axes.map(({ tag }) => tag)).toEqual(["wght"]);
    expect(info).toMatchObject({ files: 1, unread: 0 });
  });

  it("describes a face inside a collection", async () => {
    const source = new SystemSource(
      fakeApi("granted", [
        {
          postscriptName: "FontexTestCFF-Bold",
          family: "Fontex Test CFF",
          style: "Bold",
          blob: async () => collectionFile(),
        },
      ]),
    );
    const [cff] = await source.list();

    const info = await source.info(cff, { italic: false });

    expect(info.names.family).toBe("Fontex Test CFF");
    expect(info.container).toMatchObject({ face: 1, faceCount: 2 });
  });

  it("says so when the family isn't installed", async () => {
    const source = new SystemSource(fakeApi("granted", []));
    const gone = { id: "system:gone", source: "system", name: "Gone" };

    await expect(
      source.info({ ...gone, weights: [], italics: [] }, { italic: false }),
    ).rejects.toThrow("Not installed");
  });
});

describe("SystemSource, between sessions", () => {
  afterEach(() => vi.unstubAllGlobals());

  const UBUNTU = fontFile([WGHT], 200);

  it("lists from what it remembers, without reading a file", async () => {
    const reads = { count: 0 };
    const storage = fakeStorage();

    const api = fakeApi("granted", [
      countedFace("Hack", "Regular", fontFile([], 100, 1), reads),
      countedFace("Ubuntu Sans", "Regular", UBUNTU, reads),
    ]);

    const first = await new SystemSource(api, undefined, storage).list();
    expect(reads.count).toBe(2);

    // A reload: a new source over the same storage
    const second = await new SystemSource(api, undefined, storage).list();

    expect(reads.count).toBe(2);
    expect(second).toEqual(first);
    expect(second[1].axes).toEqual([WGHT]);
  });

  it("notices a font that came or went", async () => {
    const storage = fakeStorage();
    const hack = face("Hack", "Regular", fontFile([], 100, 1));
    const lato = face("Lato", "Regular", fontFile([], 100, 2));

    const names = async (faces: LocalFont[]): Promise<string[]> => {
      const source = new SystemSource(
        fakeApi("granted", faces),
        undefined,
        storage,
      );

      return (await source.list()).map(({ name }) => name);
    };

    expect(await names([hack])).toEqual(["Hack"]);
    expect(await names([hack, lato])).toEqual(["Hack", "Lato"]);
    expect(await names([lato])).toEqual(["Lato"]);
  });

  it("reads everything again once told to forget", async () => {
    const reads = { count: 0 };
    const storage = fakeStorage();

    const source = new SystemSource(
      fakeApi("granted", [
        countedFace("Hack", "Regular", fontFile([], 100, 1), reads),
      ]),
      undefined,
      storage,
    );

    await source.list();
    await source.forget();
    await source.list();

    expect(reads.count).toBe(2);
  });

  it("lists without a storage that works", async () => {
    const source = new SystemSource(
      fakeApi("granted", [face("Hack", "Regular", fontFile([]))]),
      undefined,
      {
        read: async () => "not a document",
        write: async () => {
          throw new Error("Storage is full");
        },
      },
    );

    expect((await source.list()).map(({ id }) => id)).toEqual(["system:hack"]);
  });

  it("reads a variable family's files when it loads, and lets them go", async () => {
    const page = fakePage();
    const memory = new FontMemory();
    const reads = { count: 0 };

    const source = new SystemSource(
      fakeApi("granted", [
        countedFace("Ubuntu Sans", "Regular", UBUNTU, reads),
        countedFace("Ubuntu Sans", "Bold", UBUNTU, reads),
      ]),
      memory,
      fakeStorage(),
    );

    const [ubuntu] = await source.list();
    reads.count = 0;

    const loaded = await source.load(ubuntu);
    await source.load(ubuntu);

    // One file behind both faces: asked for by each, then registered
    expect(loaded.family).toBe("fontex-system-ubuntu-sans");
    expect(reads.count).toBe(3);
    expect(page.size).toBe(1);
    expect(memory.families.size).toBe(UBUNTU.size);

    memory.release();
    expect(page.size).toBe(0);

    await source.load(ubuntu);
    expect(page.size).toBe(1);
  });

  it("lists a family again when its file changed under the same names", async () => {
    fakePage();

    let file = fontFile([WGHT], 200);
    const storage = fakeStorage();

    const source = new SystemSource(
      {
        query: async () => [face("Ubuntu Sans", "Regular", file)],
        permission: async () => "granted",
      },
      undefined,
      storage,
    );

    let changes = 0;
    source.subscribe(() => changes++);

    const [before] = await source.list();

    // Rebuilt and reinstalled: the names say nothing, the load does
    file = fontFile([WGHT, WDTH], 300);

    expect((await source.list())[0]).toEqual(before);

    await source.load(before);
    await vi.waitFor(() => expect(changes).toBe(1));

    expect((await source.list())[0].axes).toEqual([WGHT, WDTH]);
  });
});
