/**
 * Google Fonts source: lists the committed snapshot, loads through
 * the CSS2 API.
 *
 * Google's stylesheets name each family plainly (`Inter`). They are
 * fetched as text and renamed before they reach the page, so a
 * Google family never shadows a system or registry one.
 */

import { addCss, warmUp } from "./faces";
import {
  decodeSnapshot,
  GOOGLE_SOURCE_ID,
  type GoogleSnapshot,
} from "./google-snapshot";
import { cssFamily } from "./names";
import { Once } from "./once";
import { faceStyles, knobAxes, nearest, REGULAR } from "./style";
import type { Family, FontSource, LoadedFont, SourceStatus } from "./types";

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
 * `family=` value for a preview: one face, the upright closest to
 * regular. Variable families answer with a static instance.
 */
export function googlePreviewSpec(family: Family): string {
  if (family.weights.length === 0) {
    return `${family.name}:ital,wght@1,${nearest(family.italics, REGULAR)}`;
  }

  return `${family.name}:wght@${nearest(family.weights, REGULAR)}`;
}

/**
 * Rename the families of a Google stylesheet.
 *
 * @param names - Google's family name → the CSS family to use.
 */
export function renameFamilies(
  css: string,
  names: ReadonlyMap<string, string>,
): string {
  return css.replace(
    /font-family:\s*'([^']+)'/g,
    (_rule, name: string) => `font-family: '${names.get(name) ?? name}'`,
  );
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

/** Google Fonts: about 2,000 open-source families. */
export class GoogleSource implements FontSource {
  readonly id = GOOGLE_SOURCE_ID;
  readonly label = "Google Fonts";

  private readonly loads = new Once<LoadedFont>();

  /** Family id → characters its preview covers, or soon will. */
  private readonly previewed = new Map<string, Set<string>>();

  /** Previews asked for since the last flush. */
  private readonly queue = new Map<string, { family: Family; text: string }>();

  /**
   * @param snapshot - Where the listing comes from; the bundled
   *   `google-fonts.json` by default.
   */
  constructor(
    private readonly snapshot: () => Promise<GoogleSnapshot> = bundledSnapshot,
  ) {}

  async status(): Promise<SourceStatus> {
    return "ready";
  }

  async list(): Promise<Family[]> {
    return decodeSnapshot(await this.snapshot());
  }

  load(family: Family): Promise<LoadedFont> {
    return this.loads.run(family.id, async () => {
      const name = cssFamily(family.id);
      const url = googleCssUrl([googleFamilySpec(family)]);

      addCss(await fetchCss(url, new Map([[family.name, name]])));
      await warmUp(name, faceStyles(family));

      return {
        id: family.id,
        label: family.name,
        family: name,
        axes: knobAxes(family),
      };
    });
  }

  /**
   * Previews are subsets holding just the characters shown. Calls
   * made in one tick share a stylesheet, so a screenful of rows costs
   * one CSS request plus a few kilobytes per family.
   */
  preview(family: Family, text = family.name, fetch = true): string {
    if (!fetch) return previewFamily(family);

    const covered = this.previewed.get(family.id) ?? new Set<string>();
    const missing = [...text].filter((char) => !covered.has(char));

    if (missing.length > 0) {
      // Claimed before the fetch: a row redrawn meanwhile won't ask twice
      for (const char of missing) covered.add(char);
      this.previewed.set(family.id, covered);

      if (this.queue.size === 0) queueMicrotask(() => void this.flush());

      const queued = this.queue.get(family.id)?.text ?? "";
      this.queue.set(family.id, { family, text: queued + missing.join("") });
    }

    return previewFamily(family);
  }

  /** Fetch the queued previews, a batch per stylesheet. */
  private async flush(): Promise<void> {
    const queued = [...this.queue.values()];
    this.queue.clear();

    const batches: (typeof queued)[] = [];
    for (let i = 0; i < queued.length; i += PREVIEW_BATCH) {
      batches.push(queued.slice(i, i + PREVIEW_BATCH));
    }

    await Promise.all(
      batches.map(async (batch) => {
        // One `text=` serves the whole batch: ask for every character
        const chars = new Set(batch.flatMap(({ text }) => [...text]));
        const specs = batch.map(({ family }) => googlePreviewSpec(family));
        const names = new Map(
          batch.map(({ family }) => [family.name, previewFamily(family)]),
        );

        try {
          const url = googleCssUrl(specs, [...chars].sort().join(""));
          addCss(await fetchCss(url, names));
        } catch {
          // The rows stay in their fallback font; forget the claim,
          // so the next draw asks again
          for (const { family } of batch) this.previewed.delete(family.id);
        }
      }),
    );
  }
}

function previewFamily(family: Family): string {
  return `${cssFamily(family.id)}-preview`;
}

/** Fetch a Google stylesheet, with its families renamed. */
async function fetchCss(
  url: string,
  names: ReadonlyMap<string, string>,
): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Google Fonts: HTTP ${response.status}`);

  return renameFamilies(await response.text(), names);
}
