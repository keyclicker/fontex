/**
 * Bundled fonts: the families inlined into the page, so the app has
 * something to show offline.
 *
 * Their `@font-face` rules come from the `opsz.css` imports in
 * `main.ts`; this source only describes them.
 */

import { warmUp } from "./faces";
import { readFace } from "./info";
import { familyId } from "./names";
import { faceStyles, knobAxes, namedWeights } from "./style";
import type {
  AxisRange,
  FaceInfo,
  Family,
  FontSource,
  LoadedFont,
  SourceStatus,
} from "./types";

export const BUNDLED_SOURCE_ID = "bundled";

/** A font inlined into the page from `@fontsource-variable/<slug>`. */
export interface BundledFont {
  /** Fontsource package name, without the scope. */
  slug: string;
  label: string;

  /** CSS `font-family` its package registers. */
  family: string;
  axes: readonly AxisRange[];
}

/**
 * Fonts shipped inside the page.
 *
 * `main.ts` imports each one's `opsz.css` for the `@font-face` rules;
 * `tests/axes.test.ts` checks the axes against the packaged files.
 */
export const BUNDLED_FONTS: readonly BundledFont[] = [
  {
    slug: "inter",
    label: "Inter",
    family: "Inter Variable",
    axes: [
      { tag: "opsz", min: 14, default: 14, max: 32 },
      { tag: "wght", min: 100, default: 400, max: 900 },
    ],
  },
  {
    slug: "literata",
    label: "Literata",
    family: "Literata Variable",
    axes: [
      { tag: "opsz", min: 7, default: 12, max: 72 },
      { tag: "wght", min: 200, default: 400, max: 900 },
    ],
  },
  {
    slug: "source-serif-4",
    label: "Source Serif 4",
    family: "Source Serif 4 Variable",
    axes: [
      { tag: "wght", min: 200, default: 400, max: 900 },
      { tag: "opsz", min: 8, default: 20, max: 60 },
    ],
  },
];

/**
 * The family that is always there: what the app shows before the
 * user picks anything, and when a font can't be loaded.
 */
export const DEFAULT_FONT_ID = familyId(
  BUNDLED_SOURCE_ID,
  BUNDLED_FONTS[0].slug,
);

/** The fonts shipped inside the page. */
export class BundledSource implements FontSource {
  readonly id = BUNDLED_SOURCE_ID;
  readonly label = "Built in";

  async status(): Promise<SourceStatus> {
    return "ready";
  }

  async list(): Promise<Family[]> {
    return BUNDLED_FONTS.map((font) => ({
      id: familyId(this.id, font.slug),
      source: this.id,
      name: font.label,
      axes: [...font.axes],
      weights: namedWeights(font.axes),
      italics: [],
    }));
  }

  async load(family: Family): Promise<LoadedFont> {
    const cssName = this.preview(family);
    if (!cssName) throw new Error(`Not bundled: ${family.id}`);

    await warmUp(cssName, faceStyles(family));

    return {
      id: family.id,
      label: family.name,
      family: cssName,
      axes: knobAxes(family),
    };
  }

  /**
   * The files sit in the page's own `@font-face` rules, one per
   * script: all of them are at hand, and read.
   */
  async info(family: Family): Promise<FaceInfo> {
    const urls = fontFaceUrls(this.preview(family));
    if (urls.length === 0) throw new Error(`Not bundled: ${family.id}`);

    const files = await Promise.all(
      urls.map(async (url) => (await fetch(url)).arrayBuffer()),
    );

    return readFace(files);
  }

  preview(family: Family): string {
    const font = BUNDLED_FONTS.find(
      (candidate) => familyId(this.id, candidate.slug) === family.id,
    );

    return font?.family ?? "";
  }
}

/**
 * The font files the page's stylesheets declare for a CSS family:
 * `data:` URLs in the built app, where the fonts are inlined.
 */
function fontFaceUrls(cssFamily: string): string[] {
  const urls: string[] = [];

  for (const sheet of document.styleSheets) {
    let rules: CSSRuleList;

    try {
      rules = sheet.cssRules;
    } catch {
      // Another origin's stylesheet: not ours to read, nor our fonts
      continue;
    }

    for (const rule of rules) {
      if (!(rule instanceof CSSFontFaceRule)) continue;

      const name = rule.style.getPropertyValue("font-family");
      const url = rule.style
        .getPropertyValue("src")
        .match(/url\(["']?([^"')]+)/)?.[1];

      if (url && name.replace(/["']/g, "") === cssFamily) urls.push(url);
    }
  }

  return urls;
}
