import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fontStack, pageState } from "../../src/catalog";

/** Let queued microtasks and promise callbacks run. */
const settle = (): Promise<void> => new Promise((done) => setTimeout(done));

describe("fontStack", () => {
  it("ends in the missing mark once the text is in", () => {
    expect(fontStack("fontex-google-lato", "ready")).toBe(
      '"fontex-google-lato", fontex-missing',
    );
  });

  it("ends in the blank mark while anything is on its way", () => {
    expect(fontStack("fontex-google-lato", "loading")).toBe(
      '"fontex-google-lato", fontex-pending',
    );
    expect(fontStack("Lato", "failed")).toBe('"Lato", fontex-pending');
  });

  it("is the blank mark alone without a family", () => {
    expect(fontStack("", "loading")).toBe("fontex-pending");
  });
});

describe("pageState", () => {
  // What the fake page holds: shorthand → loaded, or how a load ends
  let loaded: Set<string>;
  let loads: Map<string, () => Promise<void>>;
  let asked: string[];

  const LATO = { family: "Lato", weight: "400", style: "normal" };
  const shorthand = 'normal 400 16px "Lato"';

  beforeEach(() => {
    loaded = new Set();
    loads = new Map();
    asked = [];

    vi.stubGlobal("document", {
      fonts: {
        check: (font: string) => loaded.has(font),
        load: (font: string) => {
          asked.push(font);

          const arrive = async (): Promise<void> => {
            await null;
            loaded.add(font);
          };

          return (loads.get(font) ?? arrive)();
        },
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("is ready when the page has every face", () => {
    loaded.add(shorthand);

    expect(pageState(LATO, "Lato", () => {})).toBe("ready");
    expect(asked).toEqual([]);
  });

  it("asks for the faces once, and says when they are in", async () => {
    const settled = vi.fn();

    expect(pageState(LATO, "Привіт", settled)).toBe("loading");
    expect(pageState(LATO, "Привіт", settled)).toBe("loading");
    expect(asked).toEqual([shorthand]);

    await settle();

    expect(settled).toHaveBeenCalledTimes(1);
    expect(pageState(LATO, "Привіт", settled)).toBe("ready");
  });

  it("fails a face that can't be had, and tries again later", async () => {
    const now = vi.spyOn(Date, "now").mockReturnValue(0);
    const font = { ...LATO, family: "Gone" };
    const gone = 'normal 400 16px "Gone"';

    loads.set(gone, async () => {
      throw new DOMException("", "NetworkError");
    });

    expect(pageState(font, "Gone", () => {})).toBe("loading");
    await settle();

    expect(pageState(font, "Gone", () => {})).toBe("failed");
    expect(asked).toHaveLength(1);

    now.mockReturnValue(60_000);
    expect(pageState(font, "Gone", () => {})).toBe("loading");
    expect(asked).toHaveLength(2);
  });
});
