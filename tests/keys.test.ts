import { readFileSync, writeFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  keyCaps,
  keyLabel,
  type KeyStroke,
  matches,
  parseBinding,
} from "../src/keys/binding";
import { LAYER_LETTERS } from "../src/inspect/inspect.svelte";
import { COMMANDS, KEYMAP } from "../src/keys/commands";
import { fuzzyScore } from "../src/keys/fuzzy";
import {
  claims,
  type Command,
  type FocusTarget,
  isTyping,
  Keymap,
  type KeyPress,
  leavesField,
} from "../src/keys/keymap";
import { SCOPE_GROUPS, scopeKey } from "../src/keys/scopes";
import type { App } from "../src/shell/app";
import { type ModeId, MODES } from "../src/shell/shell.svelte";

// ---------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------

type Modifier = "ctrl" | "meta" | "alt" | "shift";

/** A key press of the key at `code`, with the modifiers held. */
function press(code: string, ...held: Modifier[]): KeyPress {
  return {
    code,
    ctrlKey: held.includes("ctrl"),
    metaKey: held.includes("meta"),
    altKey: held.includes("alt"),
    shiftKey: held.includes("shift"),
    repeat: false,
  };
}

/** A focused element; `inside` names the floating box it is in. */
function element(tagName: string, type?: string, inside?: string): FocusTarget {
  return {
    tagName,
    type,
    closest: (selector) => (inside && selector.includes(inside) ? {} : null),
  };
}

const BODY = element("BODY");
const BUTTON = element("BUTTON");
const LINK = element("A");
const TEXT = element("INPUT", "text");
const SEARCH = element("INPUT", "search");
const NUMBER = element("INPUT", "number");
const RANGE = element("INPUT", "range");
const AREA = element("TEXTAREA");
const SELECT = element("SELECT");

// ---------------------------------------------------------------------
// Bindings
// ---------------------------------------------------------------------

describe("parseBinding", () => {
  it("names the physical key of a letter, a digit and a mark", () => {
    expect(parseBinding("X").code).toBe("KeyX");
    expect(parseBinding("1").code).toBe("Digit1");
    expect(parseBinding("[").code).toBe("BracketLeft");
    expect(parseBinding("/").code).toBe("Slash");
    expect(parseBinding("ArrowDown").code).toBe("ArrowDown");
  });

  it("reads the modifiers in front of the key", () => {
    expect(parseBinding("Mod+Shift+K")).toEqual({
      code: "KeyK",
      mod: true,
      alt: false,
      shift: true,
    });

    expect(parseBinding("Alt+ArrowUp")).toMatchObject({
      alt: true,
      mod: false,
    });
  });

  it("refuses what it doesn't know", () => {
    expect(() => parseBinding("Ctrl+K")).toThrow(/modifier/);
    expect(() => parseBinding("Mod+")).toThrow(/key/);
    expect(() => parseBinding("x")).toThrow(/key/);
    expect(() => parseBinding("F13")).toThrow(/key/);
  });
});

describe("matches", () => {
  const solo = parseBinding("X");
  const palette = parseBinding("Mod+K");

  it("takes the key with exactly its modifiers", () => {
    expect(matches(solo, press("KeyX"), false)).toBe(true);

    expect(matches(solo, press("KeyX", "shift"), false)).toBe(false);
    expect(matches(solo, press("KeyX", "ctrl"), false)).toBe(false);
    expect(matches(solo, press("KeyX", "alt"), false)).toBe(false);
    expect(matches(solo, press("KeyC"), false)).toBe(false);
  });

  it("goes by the physical key under a non-Latin layout", () => {
    // What a Ukrainian layout sends for the key a US one labels X
    const cyrillic: KeyStroke & { key: string } = {
      ...press("KeyX"),
      key: "ч",
    };

    expect(matches(solo, cyrillic, false)).toBe(true);
    expect(matches(parseBinding("C"), cyrillic, false)).toBe(false);
  });

  it("reads Mod as Ctrl, or as Cmd on macOS", () => {
    expect(matches(palette, press("KeyK", "ctrl"), false)).toBe(true);
    expect(matches(palette, press("KeyK", "meta"), false)).toBe(false);

    expect(matches(palette, press("KeyK", "meta"), true)).toBe(true);
    expect(matches(palette, press("KeyK", "ctrl"), true)).toBe(false);
  });

  it("leaves a combo with the other platform's modifier alone", () => {
    expect(matches(solo, press("KeyX", "meta"), false)).toBe(false);
    expect(matches(solo, press("KeyX", "ctrl"), true)).toBe(false);
    expect(matches(palette, press("KeyK", "ctrl", "meta"), false)).toBe(false);
  });
});

describe("keyCaps", () => {
  it("spells a binding for the platform", () => {
    const binding = parseBinding("Mod+Shift+K");

    expect(keyCaps(binding, false)).toEqual(["Ctrl", "Shift", "K"]);
    expect(keyCaps(binding, true)).toEqual(["⇧", "⌘", "K"]);

    expect(keyLabel(binding, false)).toBe("Ctrl+Shift+K");
    expect(keyLabel(binding, true)).toBe("⇧⌘K");
  });

  it("names keys as their caps do", () => {
    const label = (text: string): string => keyLabel(parseBinding(text), false);

    expect(label("X")).toBe("X");
    expect(label("1")).toBe("1");
    expect(label("[")).toBe("[");
    expect(label("Shift+]")).toBe("Shift+]");
    expect(label("ArrowDown")).toBe("↓");
    expect(label("PageUp")).toBe("PgUp");
  });

  it("shows Shift+/ as the question mark it types", () => {
    expect(keyCaps(parseBinding("Shift+/"), false)).toEqual(["?"]);
    expect(keyCaps(parseBinding("Shift+/"), true)).toEqual(["?"]);
  });
});

// ---------------------------------------------------------------------
// Focus rules
// ---------------------------------------------------------------------

describe("isTyping", () => {
  it("holds for whatever takes text", () => {
    for (const target of [TEXT, SEARCH, NUMBER, AREA, SELECT]) {
      expect(isTyping(target)).toBe(true);
    }

    expect(isTyping(element("INPUT"))).toBe(true);
    expect(isTyping({ ...element("DIV"), isContentEditable: true })).toBe(true);
  });

  it("doesn't for controls that take none", () => {
    for (const target of [BODY, BUTTON, RANGE, element("INPUT", "checkbox")]) {
      expect(isTyping(target)).toBe(false);
    }
  });
});

describe("claims", () => {
  const single = parseBinding("X");
  const shifted = parseBinding("Shift+X");
  const combo = parseBinding("Mod+K");
  const down = parseBinding("ArrowDown");

  it("keeps single keys in a field, shifted ones too", () => {
    for (const target of [TEXT, SEARCH, NUMBER, AREA, SELECT]) {
      expect(claims(target, single)).toBe(true);
      expect(claims(target, shifted)).toBe(true);
    }
  });

  it("lets single keys through anywhere else", () => {
    for (const target of [BODY, BUTTON, RANGE]) {
      expect(claims(target, single)).toBe(false);
    }
  });

  it("lets a combo with Mod through, a field included", () => {
    for (const target of [TEXT, AREA, BODY]) {
      expect(claims(target, combo)).toBe(false);
    }
  });

  it("lets a one-line field pass the keys that move between lines", () => {
    expect(claims(TEXT, down)).toBe(false);
    expect(claims(SEARCH, down)).toBe(false);

    // These use the arrows themselves
    for (const target of [AREA, NUMBER, SELECT, RANGE]) {
      expect(claims(target, down)).toBe(true);
    }

    expect(claims(TEXT, parseBinding("Home"))).toBe(true);
    expect(claims(BUTTON, down)).toBe(false);
  });
});

describe("leavesField", () => {
  it("lets Escape out of any field", () => {
    for (const target of [TEXT, NUMBER, AREA, SELECT]) {
      expect(leavesField("Escape", target)).toBe(true);
    }

    expect(leavesField("Escape", BUTTON)).toBe(false);
  });

  it("lets Enter out where it means nothing else", () => {
    expect(leavesField("Enter", TEXT)).toBe(true);
    expect(leavesField("NumpadEnter", NUMBER)).toBe(true);

    expect(leavesField("Enter", AREA)).toBe(false);
    expect(leavesField("Enter", SELECT)).toBe(false);
    expect(leavesField("KeyX", TEXT)).toBe(false);
  });

  it("leaves both to a dialog or a popover", () => {
    expect(leavesField("Escape", element("INPUT", "search", "dialog"))).toBe(
      false,
    );
    expect(leavesField("Enter", element("INPUT", "text", "[popover]"))).toBe(
      false,
    );
  });
});

// ---------------------------------------------------------------------
// Keymap
// ---------------------------------------------------------------------

describe("Keymap", () => {
  interface Fake {
    overlaid: boolean;
  }

  const command = (
    id: string,
    keys: string,
    more: Partial<Command<Fake>> = {},
  ): Command<Fake> => ({
    id,
    title: id,
    keys: [keys],
    scope: "app",
    run: () => {},
    ...more,
  });

  const keymap = new Keymap<Fake>([
    command("theme", "Shift+T"),
    command("palette", "Mod+K", { inDialogs: true }),
    command("lists", "L", { scope: ["library"] }),
    command("open", "Enter", { scope: ["library"] }),
    command("split", "S", { scope: ["compare", "characters"] }),
    command("solo", "X", {
      scope: ["compare", "characters"],
      enabled: (app) => app.overlaid,
    }),
    command("show", "Z", { scope: ["font"] }),
    command("larger", "]", {
      scope: ["font", "compare", "characters"],
      repeat: true,
    }),
    command("next", "ArrowDown", { scope: ["library"], repeat: true }),
  ]);

  /** The id of the command a press runs in Compare, or in `mode`. */
  function found(
    stroke: KeyPress,
    target: FocusTarget | null = BODY,
    mode: ModeId = "compare",
    app: Fake = { overlaid: true },
  ): string | undefined {
    return keymap.find(stroke, { app, mode, target, mac: false })?.id;
  }

  it("finds the command bound to a key", () => {
    expect(found(press("KeyS"))).toBe("split");
    expect(found(press("KeyT", "shift"))).toBe("theme");
    expect(found(press("KeyK", "ctrl"))).toBe("palette");

    expect(found(press("KeyS"), null)).toBe("split");
    expect(found(press("KeyQ"))).toBeUndefined();
  });

  it("keeps a mode's commands to the modes it names", () => {
    expect(found(press("KeyL"))).toBeUndefined();
    expect(found(press("KeyL"), BODY, "library")).toBe("lists");

    expect(found(press("KeyS"), BODY, "library")).toBeUndefined();
    expect(found(press("KeyS"), BODY, "font")).toBeUndefined();
    expect(found(press("KeyS"), BODY, "characters")).toBe("split");
    expect(found(press("KeyT", "shift"), BODY, "library")).toBe("theme");

    for (const mode of ["font", "compare", "characters"] as const) {
      expect(found(press("BracketRight"), BODY, mode)).toBe("larger");
    }
  });

  it("skips a command that isn't enabled", () => {
    expect(found(press("KeyX"))).toBe("solo");
    expect(
      found(press("KeyX"), BODY, "compare", { overlaid: false }),
    ).toBeUndefined();
  });

  it("holds single keys back while the user types", () => {
    for (const target of [TEXT, SEARCH, NUMBER, AREA, SELECT]) {
      expect(found(press("KeyS"), target)).toBeUndefined();
      expect(found(press("KeyT", "shift"), target)).toBeUndefined();
      expect(found(press("BracketRight"), target)).toBeUndefined();
    }

    expect(found(press("KeyK", "ctrl"), AREA)).toBe("palette");
    expect(found(press("KeyS"), BUTTON)).toBe("split");
  });

  it("leaves a slider the keys that move it", () => {
    expect(found(press("ArrowDown"), RANGE, "library")).toBeUndefined();
    expect(found(press("ArrowDown"), BUTTON, "library")).toBe("next");
    expect(found(press("ArrowDown"), SEARCH, "library")).toBe("next");

    expect(found(press("KeyL"), RANGE, "library")).toBe("lists");
  });

  it("leaves a button the keys that press it", () => {
    expect(found(press("Enter"), BODY, "library")).toBe("open");
    expect(found(press("Enter"), BUTTON, "library")).toBeUndefined();
    expect(found(press("Enter"), LINK, "library")).toBeUndefined();

    expect(found(press("KeyL"), BUTTON, "library")).toBe("lists");
  });

  it("repeats only what asks for it", () => {
    const held = (code: string): KeyPress => ({ ...press(code), repeat: true });

    expect(found(held("BracketRight"))).toBe("larger");
    expect(found(held("KeyS"))).toBeUndefined();
  });

  it("stays out of dialogs and popovers", () => {
    const sheet = element("BUTTON", undefined, "dialog");
    const menu = element("BUTTON", undefined, "[popover]");

    expect(found(press("KeyS"), sheet)).toBeUndefined();
    expect(found(press("KeyS"), menu)).toBeUndefined();

    expect(found(press("KeyK", "ctrl"), sheet)).toBe("palette");
  });

  it("spells a command's first binding", () => {
    expect(keymap.label("palette", false)).toBe("Ctrl+K");
    expect(keymap.label("palette", true)).toBe("⌘K");
    expect(keymap.caps("theme", true)).toEqual([["⇧", "T"]]);
  });

  it("reports commands that would fight over a key", () => {
    const clashing = new Keymap<Fake>([
      command("theme", "Shift+T"),
      command("tint", "Shift+T", { scope: ["compare"] }),
      command("lists", "L", { scope: ["library"] }),
      command("link", "L", { scope: ["font", "compare"] }),
      command("show", "Z", { scope: ["font"] }),
      command("solo", "Z", { scope: ["compare", "characters"] }),
      command("edit", "N", { scope: ["font", "compare"] }),
      command("pick", "N", { scope: ["compare", "characters"] }),
    ]);

    // Two modes are never open together: `L` and `Z` are free in each
    expect(clashing.conflicts()).toEqual([
      { ids: ["theme", "tint"], keys: "Shift+T" },
      { ids: ["edit", "pick"], keys: "N" },
    ]);
  });

  it("refuses a keymap with a repeated id or a broken binding", () => {
    expect(
      () => new Keymap<Fake>([command("a", "A"), command("a", "B")]),
    ).toThrow(/Duplicate/);

    expect(() => new Keymap<Fake>([command("a", "Hyper+A")])).toThrow(
      /modifier/,
    );
  });
});

// ---------------------------------------------------------------------
// The app's keymap
// ---------------------------------------------------------------------

describe("COMMANDS", () => {
  const bindings = COMMANDS.flatMap((command) =>
    command.keys.map((keys) => ({ id: command.id, keys })),
  );

  it("gives no two commands that can be active together one key", () => {
    expect(KEYMAP.conflicts()).toEqual([]);
  });

  it("stays off the combos of a browser and of a menu bar", () => {
    // Tabs, windows, the address bar, reload, quit, hide, minimize;
    // undo, cut, copy, paste, select all
    const owned = /^(Digit\d|Key[WTNLRQHMZXCVA]|Tab)$/;

    // Back and forward in the history
    const history = /^Arrow(Left|Right)$/;

    for (const { id, keys } of bindings) {
      const { code, mod, alt } = parseBinding(keys);

      expect(mod && owned.test(code), `${id}: ${keys}`).toBe(false);
      expect(alt && history.test(code), `${id}: ${keys}`).toBe(false);
    }
  });

  it("keeps Enter, Space and Tab for the controls", () => {
    for (const { id, keys } of bindings) {
      const binding = parseBinding(keys);

      // Enter opens a font, unless a focused control presses with it
      expect(binding.code, `${id}: ${keys}`).not.toMatch(/^(Space|Tab)$/);
      if (binding.code === "Enter") expect(claims(BUTTON, binding)).toBe(true);
    }
  });

  it("rates the selected font with 1 to 5, and clears with 0", () => {
    const rated: number[] = [];

    const app = {
      library: {
        selected: {},
        state: { selected: "google:lato" },
        rate: (_id: string, rating: number) => rated.push(rating),
      },
    } as unknown as App;

    for (const digit of [1, 2, 3, 4, 5, 0]) {
      const command = KEYMAP.find(press(`Digit${digit}`), {
        app,
        mode: "library",
        target: BODY,
        mac: false,
      });

      void command?.run(app);
    }

    expect(rated).toEqual([1, 2, 3, 4, 5, 0]);
  });

  it("rates nothing while no font is selected, or in a field", () => {
    const none = { library: { selected: undefined } } as unknown as App;
    const some = { library: { selected: {} } } as unknown as App;

    const found = (app: App, target: FocusTarget): string | undefined =>
      KEYMAP.find(press("Digit3"), { app, mode: "library", target, mac: false })
        ?.id;

    expect(found(none, BODY)).toBeUndefined();
    expect(found(some, BODY)).toBe("library.rate-3");
    expect(found(some, SEARCH)).toBeUndefined();
    expect(found(some, NUMBER)).toBeUndefined();
  });

  it("selects layers A to D with Z, X, C and V, in every layer mode", () => {
    const picked: number[] = [];

    // Three layers: D has no layer to select
    const app = {
      inspect: {
        layers: [{}, {}, {}],
        selectAt: (index: number) => picked.push(index),
      },
    } as unknown as App;

    for (const mode of ["font", "compare", "characters"] as const) {
      picked.length = 0;

      for (const key of ["KeyZ", "KeyX", "KeyC", "KeyV"]) {
        const command = KEYMAP.find(press(key), {
          app,
          mode,
          target: BODY,
          mac: false,
        });

        void command?.run(app);
      }

      expect(picked, mode).toEqual([0, 1, 2]);
    }
  });

  it("puts the selected font on slots Z to V, up to the next free", () => {
    const pressed: number[] = [];

    // Two layers: C adds a third, V has no slot
    const app = {
      library: {
        selected: {},
        state: { selected: "google:lato" },
        layers: {
          slots: () => [{}, {}, {}],
          pressSlot: (index: number) => pressed.push(index),
        },
      },
    } as unknown as App;

    for (const key of ["KeyZ", "KeyX", "KeyC", "KeyV"]) {
      const command = KEYMAP.find(press(key), {
        app,
        mode: "library",
        target: BODY,
        mac: false,
      });

      void command?.run(app);
    }

    expect(pressed).toEqual([0, 1, 2]);
  });

  it("puts nothing on a slot while no font is selected", () => {
    const app = { library: { selected: undefined } } as unknown as App;

    const command = KEYMAP.find(press("KeyZ"), {
      app,
      mode: "library",
      target: BODY,
      mac: false,
    });

    expect(command).toBeUndefined();
  });

  it("leaves the bare digits to the modes", () => {
    for (const command of COMMANDS) {
      if (command.scope !== "app") continue;

      for (const keys of command.keys) {
        const { code, mod } = parseBinding(keys);

        expect(!mod && /^Digit\d$/.test(code), `${command.id}: ${keys}`).toBe(
          false,
        );
      }
    }
  });

  it("opens the modes and the inspector with the same keys everywhere", () => {
    const app = {} as App;

    for (const { id: mode } of MODES) {
      const found = (code: string, ...held: Modifier[]): string | undefined =>
        KEYMAP.find(press(code, ...held), {
          app,
          mode,
          target: BODY,
          mac: false,
        })?.id;

      expect(found("KeyQ")).toBe("app.library");
      expect(found("KeyW")).toBe("app.font");
      expect(found("KeyE")).toBe("app.compare");
      expect(found("KeyR")).toBe("app.characters");
      expect(found("KeyI", "shift")).toBe("app.inspector");
    }

    // Single keys: they wait while the user types
    const typed = KEYMAP.find(press("KeyW"), {
      app,
      mode: "library",
      target: SEARCH,
      mac: false,
    });

    expect(typed).toBeUndefined();
  });

  it("runs a letter shortcut under a Cyrillic layout", () => {
    const app = { inspect: { layers: [{}, {}] } } as unknown as App;

    // `ч` on a Ukrainian layout, `X` on a US one
    const stroke = { ...press("KeyX"), key: "ч" };

    const command = KEYMAP.find(stroke, {
      app,
      mode: "compare",
      target: BODY,
      mac: false,
    });

    expect(command?.id).toBe("inspect.layer-x");
  });

  it("selects each layer with the key its letter names", () => {
    for (const letter of LAYER_LETTERS) {
      const id = `inspect.layer-${letter.toLowerCase()}`;
      const command = COMMANDS.find((command) => command.id === id);

      expect(command?.keys, id).toEqual([letter]);
      expect(command?.title).toBe(`Select layer ${letter}`);
    }
  });
});

// ---------------------------------------------------------------------
// Fuzzy search
// ---------------------------------------------------------------------

describe("fuzzyScore", () => {
  it("wants every letter, in order", () => {
    expect(fuzzyScore("swap", "Swap A and B")).toBeDefined();
    expect(fuzzyScore("sab", "Swap A and B")).toBeDefined();
    expect(fuzzyScore("SW ap", "Swap A and B")).toBeDefined();

    expect(fuzzyScore("bas", "Swap A and B")).toBeUndefined();
    expect(fuzzyScore("swapx", "Swap A and B")).toBeUndefined();
  });

  it("ranks word starts and runs of letters higher", () => {
    const score = (text: string): number => fuzzyScore("sp", text)!;

    expect(score("Split view")).toBeGreaterThan(score("Swap A and B"));
    expect(score("Split view")).toBeGreaterThan(score("Search the fonts up"));
  });

  it("matches anything with an empty query", () => {
    expect(fuzzyScore("", "Swap A and B")).toBeDefined();
  });
});

// ---------------------------------------------------------------------
// README
// ---------------------------------------------------------------------

describe("README", () => {
  const README = new URL("../README.md", import.meta.url);

  const START = "<!-- shortcuts:start -->";
  const END = "<!-- shortcuts:end -->";

  /** The shortcut tables, one per scope, as the README holds them. */
  function tables(): string {
    const blocks = SCOPE_GROUPS.map(({ key, title }) => {
      const rows = COMMANDS.filter(
        (command) => scopeKey(command.scope) === key,
      ).map(({ id, title }) => {
        const keys = KEYMAP.caps(id, false)
          .map((caps) => `\`${caps.join("+")}\``)
          .join(" or ");

        return `| ${keys} | ${title} |`;
      });

      return [`**${title}**`, "", "| Keys | What |", "| --- | --- |", ...rows];
    });

    return blocks.map((block) => block.join("\n")).join("\n\n");
  }

  // `npm run sync:keys` rewrites the tables; `npm test` checks them
  it("lists the shortcuts of the keymap", () => {
    const readme = readFileSync(README, "utf8");

    const from = readme.indexOf(START);
    const to = readme.indexOf(END);

    expect(from, "the start marker").toBeGreaterThan(-1);
    expect(to, "the end marker").toBeGreaterThan(from);

    const head = readme.slice(0, from + START.length);
    const expected = `${head}\n\n${tables()}\n\n${readme.slice(to)}`;

    if (process.env.FONTEX_SYNC) writeFileSync(README, expected);
    else expect(readme, "run `npm run sync:keys`").toBe(expected);
  });
});
