/**
 * Google Fonts source: lists the committed snapshot, loads through
 * the CSS2 API.
 *
 * Google's stylesheets name each family plainly (`Inter`). They are
 * fetched as text and only read: every face is registered under our
 * own name, so a Google family never shadows a system or registry one.
 */

import type { FaceSpec } from "./cache";
import { fetchFace, removeFaces } from "./faces";
import {
  decodeSnapshot,
  GOOGLE_SOURCE_ID,
  type GoogleSnapshot,
} from "./google-snapshot";
import { drawnStyle, faceKey } from "./info";
import { expired } from "./marks";
import { cssFamily, previewFamily } from "./names";
import { knobAxes, REGULAR } from "./style";
import type {
  FaceInfo,
  FaceStyle,
  Family,
  FontSource,
  LoadedFont,
  PreviewFont,
  PreviewStyle,
  SourceStatus,
} from "./types";
import { WebFonts } from "./webfonts";

const CSS_API = "https://fonts.googleapis.com/css2";

// Families per preview stylesheet: keeps the URL well under 2 KB
const PREVIEW_BATCH = 24;

// In every subset: the browser takes a line's height and baseline
// from the first font that has a space, so a subset without one hands
// them to the next font in the stack
const SPACE = " ";

// ---------------------------------------------------------------------
// CSS API URLs
// ---------------------------------------------------------------------

/**
 * One `family=` value of a CSS2 URL: every face of a static family,
 * or the full range of every axis of a variable one.
 *
 * @example
 * googleFamilySpec(inter);
 * // "Inter:ital,opsz,wght@0,14..32,100..900;1,14..32,100..900"
 * googleFamilySpec(abel); // "Abel:wght@400"
 */
export function googleFamilySpec(family: Family): string {
  const axes = family.axes ?? [];
  const hasWeightAxis = axes.some((axis) => axis.tag === "wght");
  const hasItalics = family.italics.length > 0;

  // Without a `wght` axis the weight is one more coordinate, filled
  // in per face: `wght@400;700`
  const columns = sortAxes([
    ...axes.map(({ tag, min, max }) => ({ tag, range: `${min}..${max}` })),
    ...(hasWeightAxis ? [] : [{ tag: "wght", range: "" }]),
  ]);

  /** Tuples of one style: one per weight, or one variable face. */
  const tuples = (ital: string, weights: number[]): string[] => {
    const faces = hasWeightAxis ? weights.slice(0, 1) : weights;

    return faces.map((weight) =>
      [
        ...(hasItalics ? [ital] : []),
        ...columns.map((column) => column.range || String(weight)),
      ].join(","),
    );
  };

  const tags = [
    ...(hasItalics ? ["ital"] : []),
    ...columns.map((column) => column.tag),
  ];
  const faces = [
    ...tuples("0", family.weights),
    ...tuples("1", family.italics),
  ];

  return `${family.name}:${tags.join(",")}@${faces.join(";")}`;
}

/**
 * Stylesheet URL for whole families.
 *
 * @param text - Ask for a subset holding only these characters: a few
 *   kilobytes per family instead of the whole font.
 */
export function googleCssUrl(specs: string[], text?: string): string {
  const params = specs.map((spec) => `family=${encodeSpec(spec)}`);

  if (text !== undefined) params.push(`text=${encodeURIComponent(text)}`);
  params.push("display=swap");

  return `${CSS_API}?${params.join("&")}`;
}

/**
 * `family=` value for a preview: one static face per style. Variable
 * families answer with an instance at each weight.
 *
 * @param styles - Styles the family has; its regular by default.
 *
 * @example
 * googlePreviewSpec(lato); // "Lato:wght@400"
 * googlePreviewSpec(lato, [bold, italic]); // "Lato:ital,wght@0,700;1,400"
 */
export function googlePreviewSpec(
  family: Family,
  styles: readonly PreviewStyle[] = [regularOf(family)],
): string {
  const sorted = [...styles].sort(
    (a, b) => Number(a.italic) - Number(b.italic) || a.weight - b.weight,
  );

  if (!sorted.some(({ italic }) => italic)) {
    const weights = sorted.map(({ weight }) => weight);

    return `${family.name}:wght@${weights.join(";")}`;
  }

  const tuples = sorted.map(
    ({ weight, italic }) => `${Number(italic)},${weight}`,
  );

  return `${family.name}:ital,wght@${tuples.join(";")}`;
}

/** The style a family's preview draws in unless told otherwise. */
function regularOf(family: Family): PreviewStyle {
  return drawnStyle(family, { weight: REGULAR, italic: false });
}

/** One `@font-face` rule of a Google stylesheet. */
export interface GoogleFace {
  /** The family as Google names it, e.g. `Source Serif 4`. */
  family: string;

  /** The font file. */
  url: string;
  descriptors: FontFaceDescriptors;
}

/**
 * Read the `@font-face` rules of a Google stylesheet. A rule without
 * a family or a file is skipped.
 */
export function parseFaces(css: string): GoogleFace[] {
  const faces: GoogleFace[] = [];

  for (const [, body] of css.matchAll(/@font-face\s*{([^}]*)}/g)) {
    /** The value of one descriptor of the rule. */
    const read = (descriptor: string): string | undefined =>
      body.match(new RegExp(`${descriptor}:\\s*([^;]+)`))?.[1].trim();

    const family = read("font-family")?.replace(/^['"]|['"]$/g, "");
    const url = read("src")?.match(/url\(['"]?([^'")]+)/)?.[1];
    if (!family || !url) continue;

    faces.push({
      family,
      url,
      descriptors: {
        style: read("font-style"),
        weight: read("font-weight"),
        stretch: read("font-stretch"),
        display: read("font-display") as FontDisplay | undefined,
        unicodeRange: read("unicode-range"),
      },
    });
  }

  return faces;
}

// The letter a face has to cover to count as Latin
const LATIN_PROBE = "A".codePointAt(0)!;

/**
 * Whether a face's `unicode-range` takes in basic Latin. A face
 * without a range covers everything.
 *
 * @example
 * coversLatin("U+0000-00FF, U+0131"); // true
 * coversLatin("U+0400-045F"); // false
 */
export function coversLatin(unicodeRange: string | undefined): boolean {
  if (!unicodeRange) return true;

  return unicodeRange.split(",").some((part) => {
    const [from, to = from] = part
      .trim()
      .replace(/^U\+/i, "")
      .split("-")
      .map((hex) => parseInt(hex, 16));

    return from <= LATIN_PROBE && LATIN_PROBE <= to;
  });
}

/** The API's axis order: lowercase tags first, each group sorted. */
function sortAxes<T extends { tag: string }>(axes: T[]): T[] {
  const isCustom = (tag: string): boolean => tag === tag.toUpperCase();

  return [...axes].sort(
    (a, b) =>
      Number(isCustom(a.tag)) - Number(isCustom(b.tag)) ||
      (a.tag < b.tag ? -1 : 1),
  );
}

/** Percent-encode a spec the way the API reads it: `+` for spaces. */
function encodeSpec(spec: string): string {
  return encodeURIComponent(spec)
    .replace(/%20/g, "+")
    .replace(/%3A/g, ":")
    .replace(/%40/g, "@")
    .replace(/%2C/g, ",")
    .replace(/%3B/g, ";");
}

// ---------------------------------------------------------------------
// Source
// ---------------------------------------------------------------------

/** Read the snapshot bundled with the app. */
async function bundledSnapshot(): Promise<GoogleSnapshot> {
  const { default: json } = await import("./google-fonts.json?raw");

  return JSON.parse(json) as GoogleSnapshot;
}

/** What a family's rows show: subsets holding just their text. */
interface Preview {
  /** Style key → characters asked for, come in or not. */
  asked: Map<string, Set<string>>;

  /** Style key → characters whose faces are on the page. */
  arrived: Map<string, Set<string>>;

  /** Its faces on the page, one per style and fetch. */
  faces: FontFace[];
}

/** A family's preview faces still to fetch. */
interface Queued {
  family: Family;

  /** Style key → style. */
  styles: Map<string, PreviewStyle>;

  /** Characters missing from any of them. */
  text: string;
}

/** Google Fonts: about 2,000 open-source families. */
export class GoogleSource implements FontSource {
  readonly id = GOOGLE_SOURCE_ID;
  readonly label = "Google Fonts";

  /** Family id → its preview. */
  private readonly previews = new Map<string, Preview>();

  /** Previews asked for since the last flush, by family id. */
  private readonly queue = new Map<string, Queued>();

  /** Family id → when its preview last failed to come. */
  private readonly failures = new Map<string, number>();

  /**
   * @param snapshot - Where the listing comes from; the bundled
   *   `google-fonts.json` by default.
   * @param web - Loads and stores the families; on its own, nothing
   *   is stored.
   */
  constructor(
    private readonly snapshot: () => Promise<GoogleSnapshot> = bundledSnapshot,
    private readonly web: WebFonts = new WebFonts(),
  ) {}

  async status(): Promise<SourceStatus> {
    return "ready";
  }

  async list(): Promise<Family[]> {
    return decodeSnapshot(await this.snapshot());
  }

  async load(family: Family): Promise<LoadedFont> {
    await this.web.load(family.id, () => this.manifest(family));

    return {
      id: family.id,
      label: family.name,
      family: cssFamily(family.id),
      axes: knobAxes(family),
    };
  }

  /**
   * A face is a handful of files, one per script. The ones a text
   * needed are read; `whole` fetches the rest.
   */
  info(family: Family, style: FaceStyle, whole: boolean): Promise<FaceInfo> {
    return this.web.info(family.id, () => this.manifest(family), style, whole);
  }

  /**
   * Previews are subsets holding just the characters shown, one per
   * style. Calls made in one tick share a stylesheet, so a screenful
   * of rows costs one CSS request plus a few kilobytes per family. A
   * style asked for once is never asked again.
   *
   * A row is `loading` until every character of its text has come
   * in: one the font lacks is then missing, one still on its way is
   * not. A failed fetch is asked again a while later.
   *
   * A family that is at hand whole needs none of that: its own files
   * draw the row, in any style.
   */
  preview(
    family: Family,
    text = family.name,
    fetch = true,
    style = regularOf(family),
  ): PreviewFont {
    const preview = this.covers(family.id, text, style)
      ? { family: previewFamily(family.id), state: "ready" as const }
      : undefined;

    return (
      this.web.row(family.id, fetch, () => this.load(family), preview) ??
      preview ??
      this.subset(family, text, fetch, style)
    );
  }

  /** Whether the subsets on the page hold every character of `text`. */
  private covers(id: string, text: string, style: PreviewStyle): boolean {
    const arrived = this.previews.get(id)?.arrived.get(faceKey(style));

    return !!arrived && [...text, SPACE].every((char) => arrived.has(char));
  }

  /** A row whose characters haven't all come in: ask, unless failed. */
  private subset(
    family: Family,
    text: string,
    fetch: boolean,
    style: PreviewStyle,
  ): PreviewFont {
    const failed = this.failures.get(family.id);
    const waiting = failed !== undefined && !expired(failed);

    if (fetch && !waiting) {
      this.failures.delete(family.id);
      this.ask(family, text, style);
    }

    return {
      family: previewFamily(family.id),
      state: failed !== undefined ? "failed" : "loading",
    };
  }

  /**
   * The faces of a whole family, as the CSS API lists them. The ones
   * that cover Latin come with the family: a knob that reaches a new
   * weight shouldn't flash the fallback font. Other scripts wait for
   * a sample that needs them.
   */
  private async manifest(family: Family): Promise<FaceSpec[]> {
    const css = await fetchCss(googleCssUrl([googleFamilySpec(family)]));

    return parseFaces(css).map(({ url, descriptors }) => ({
      url,
      descriptors,
      eager: coversLatin(descriptors.unicodeRange),
    }));
  }

  /** Queue the characters of `text` a style of a preview lacks. */
  private ask(family: Family, text: string, style: PreviewStyle): void {
    this.web.memory.previews.touch(family.id);

    const key = faceKey(style);
    const preview = this.previews.get(family.id) ?? {
      asked: new Map<string, Set<string>>(),
      arrived: new Map<string, Set<string>>(),
      faces: [],
    };
    const asked = preview.asked.get(key) ?? new Set<string>();
    const missing = [...text, SPACE].filter((char) => !asked.has(char));

    if (missing.length === 0) return;

    // Claimed before the fetch: a row redrawn meanwhile won't ask twice
    for (const char of missing) asked.add(char);
    preview.asked.set(key, asked);
    this.previews.set(family.id, preview);

    if (this.queue.size === 0) queueMicrotask(() => void this.flush());

    const queued = this.queue.get(family.id) ?? {
      family,
      styles: new Map(),
      text: "",
    };

    queued.styles.set(key, style);
    queued.text += missing.join("");
    this.queue.set(family.id, queued);
  }

  /** Fetch the queued previews, a batch per stylesheet. */
  private async flush(): Promise<void> {
    const queued = [...this.queue.values()];
    this.queue.clear();

    const batches: Queued[][] = [];
    for (let i = 0; i < queued.length; i += PREVIEW_BATCH) {
      batches.push(queued.slice(i, i + PREVIEW_BATCH));
    }

    await Promise.all(batches.map((batch) => this.fetchBatch(batch)));
  }

  /** Fetch the previews of a batch: one stylesheet, then their files. */
  private async fetchBatch(batch: Queued[]): Promise<void> {
    // One `text=` serves the whole batch: ask for every character
    const chars = new Set(batch.flatMap(({ text }) => [...text]));
    const specs = batch.map(({ family, styles }) =>
      googlePreviewSpec(family, [...styles.values()]),
    );

    let faces: GoogleFace[] = [];

    try {
      const url = googleCssUrl(specs, [...chars].sort().join(""));

      faces = parseFaces(await fetchCss(url));
    } catch {
      // Nothing came: every family of the batch failed
    }

    await Promise.all(
      batch.map(async (queued) => {
        const { id, name } = queued.family;
        const own = faces.filter((face) => face.family === name);

        if (await this.show(id, own)) this.arrive(queued, chars);
        else this.fail(queued, chars);

        this.web.memory.changed();
      }),
    );
  }

  /** Note the characters a family's new faces brought, per style. */
  private arrive(queued: Queued, chars: ReadonlySet<string>): void {
    const preview = this.previews.get(queued.family.id);

    // Released while its faces came in: the next draw asks again
    if (!preview) return;

    for (const key of queued.styles.keys()) {
      const arrived = preview.arrived.get(key) ?? new Set<string>();

      for (const char of chars) arrived.add(char);
      preview.arrived.set(key, arrived);
    }
  }

  /**
   * Note a family whose preview couldn't be had: its rows say so, and
   * what they asked for is asked again once the failure has stood a
   * while.
   */
  private fail(queued: Queued, chars: ReadonlySet<string>): void {
    const { id } = queued.family;
    const preview = this.previews.get(id);

    this.failures.set(id, Date.now());

    for (const key of queued.styles.keys()) {
      const asked = preview?.asked.get(key);
      const arrived = preview?.arrived.get(key);

      for (const char of chars) {
        if (!arrived?.has(char)) asked?.delete(char);
      }
    }
  }

  /**
   * Fetch faces of a family's preview and put them on the page, all
   * or none.
   *
   * @returns Whether they could be had.
   */
  private async show(id: string, faces: GoogleFace[]): Promise<boolean> {
    const added = await Promise.allSettled(
      faces.map(({ url, descriptors }) =>
        fetchFace(previewFamily(id), url, descriptors),
      ),
    );

    const loaded = added.flatMap((result) =>
      result.status === "fulfilled" ? [result.value] : [],
    );
    const complete = loaded.length > 0 && loaded.length === faces.length;

    // Released while they came in, a preview wants none of them
    const preview = this.previews.get(id);

    if (!complete || !preview) {
      removeFaces(loaded);

      return complete;
    }

    preview.faces.push(...loaded);

    this.web.memory.previews.put(id, preview.faces.length, () =>
      this.forget(id),
    );

    return true;
  }

  /** Take a family's preview off the page. */
  private forget(id: string): void {
    removeFaces(this.previews.get(id)?.faces ?? []);
    this.previews.delete(id);
  }
}

/** @throws If the CSS API doesn't answer with a stylesheet. */
async function fetchCss(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Google Fonts: HTTP ${response.status}`);

  return response.text();
}
