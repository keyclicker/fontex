/**
 * Google Fonts source: lists the committed snapshot, loads through
 * the CSS2 API.
 *
 * Google's stylesheets name each family plainly (`Inter`). They are
 * fetched as text and only read: every face is registered under our
 * own name, so a Google family never shadows a system or registry one.
 */

import type { FaceSpec } from "./cache";
import { lazyFace, removeFaces } from "./faces";
import {
  decodeSnapshot,
  GOOGLE_SOURCE_ID,
  type GoogleSnapshot,
} from "./google-snapshot";
import { drawnStyle, faceKey } from "./info";
import { cssFamily, previewFamily } from "./names";
import { knobAxes, REGULAR } from "./style";
import type {
  FaceInfo,
  FaceStyle,
  Family,
  FontSource,
  LoadedFont,
  PreviewStyle,
  SourceStatus,
} from "./types";
import { WebFonts } from "./webfonts";

const CSS_API = "https://fonts.googleapis.com/css2";

// Families per preview stylesheet: keeps the URL well under 2 KB
const PREVIEW_BATCH = 24;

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
  /** Style key → characters it covers, or soon will. */
  chars: Map<string, Set<string>>;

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
   * A family that is at hand whole needs none of that: its own files
   * draw the row, in any style.
   */
  preview(
    family: Family,
    text = family.name,
    fetch = true,
    style = regularOf(family),
  ): string {
    if (this.web.has(family.id)) {
      if (fetch) this.load(family).catch(() => {});

      return cssFamily(family.id);
    }

    if (fetch) this.ask(family, text, style);

    return previewFamily(family.id);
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
      chars: new Map<string, Set<string>>(),
      faces: [],
    };
    const chars = preview.chars.get(key) ?? new Set<string>();
    const missing = [...text].filter((char) => !chars.has(char));

    if (missing.length === 0) return;

    // Claimed before the fetch: a row redrawn meanwhile won't ask twice
    for (const char of missing) chars.add(char);
    preview.chars.set(key, chars);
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

    await Promise.all(
      batches.map(async (batch) => {
        // One `text=` serves the whole batch: ask for every character
        const chars = new Set(batch.flatMap(({ text }) => [...text]));
        const specs = batch.map(({ family, styles }) =>
          googlePreviewSpec(family, [...styles.values()]),
        );
        const ids = new Map(
          batch.map(({ family }) => [family.name, family.id]),
        );

        try {
          const url = googleCssUrl(specs, [...chars].sort().join(""));

          for (const face of parseFaces(await fetchCss(url))) {
            const id = ids.get(face.family);
            if (id) this.show(id, face);
          }
        } catch {
          // The rows stay in their fallback font; forget the claim,
          // so the next draw asks again
          for (const { family } of batch) this.forget(family.id);
        }
      }),
    );
  }

  /** Put one more face of a family's preview on the page. */
  private show(id: string, { url, descriptors }: GoogleFace): void {
    const preview = this.previews.get(id);

    // Released while its stylesheet came in: the next draw asks again
    if (!preview) return;

    preview.faces.push(lazyFace(previewFamily(id), url, descriptors));

    this.web.memory.previews.put(id, preview.faces.length, () =>
      this.forget(id),
    );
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
