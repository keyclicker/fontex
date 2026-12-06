/**
 * Font library: the bundled fonts plus whatever the user loads from
 * files or URLs.
 */

import { type Axis, FontFormatError, readAxes } from "./axes";

/** A font the stage can render, with the axes its knobs expose. */
export interface FontEntry {
  /** Stable across reloads of the same file or URL. */
  id: string;
  label: string;
  /** CSS `font-family` this entry is registered under. */
  family: string;
  /** Adjustable axes only: `min < max`. */
  axes: Axis[];
}

/** A font inlined into the page from `@fontsource-variable/<slug>`. */
export interface BundledFont {
  /** Fontsource package name, without the scope. */
  slug: string;
  label: string;
  family: string;
  axes: readonly Axis[];
}

/**
 * Fonts shipped inside the page; the first one is the fallback.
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

/** Registry of renderable fonts. */
export class FontLibrary {
  private readonly entries = new Map<string, FontEntry>(
    BUNDLED_FONTS.map((font) => {
      const id = `bundled:${font.slug}`;
      const { label, family } = font;

      return [id, { id, label, family, axes: [...font.axes] }];
    }),
  );

  /** What an unknown id resolves to. */
  private readonly fallback: FontEntry = this.list()[0];
  private readonly faces = new Map<string, FontFace>();
  private serial = 0;

  /** Every font, bundled first, then in load order. */
  list(): FontEntry[] {
    return [...this.entries.values()];
  }

  has(id: string): boolean {
    return this.entries.has(id);
  }

  /** Look a font up; unknown ids resolve to the first bundled font. */
  get(id: string): FontEntry {
    return this.entries.get(id) ?? this.fallback;
  }

  /** Load a font from a picked or dropped file. */
  async addFile(file: File): Promise<FontEntry> {
    const bytes = await file.arrayBuffer();

    return this.register(`file:${file.name}`, file.name, bytes);
  }

  /** Fetch a font; `url` may be relative to the page. */
  async addUrl(url: string): Promise<FontEntry> {
    const resolved = new URL(url, location.href);

    // Skip the HTTP cache: a rebuilt font must show up on reload
    const response = await fetch(resolved, { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const name = resolved.pathname.split("/").pop() || resolved.host;
    const bytes = await response.arrayBuffer();

    return this.register(`url:${resolved.href}`, decodeURI(name), bytes);
  }

  /**
   * Register font bytes under `id`. Loading the same id again swaps
   * the face in place, so variants that use it pick up the new build.
   */
  private async register(
    id: string,
    label: string,
    bytes: ArrayBuffer,
  ): Promise<FontEntry> {
    const axes = (await readAxes(bytes)).filter((axis) => axis.min < axis.max);

    // A fresh family name makes the browser restyle on replacement
    const family = `fontex-${++this.serial}`;
    const face = new FontFace(family, bytes);

    try {
      await face.load();
    } catch {
      throw new FontFormatError("The browser rejected this font");
    }

    const previous = this.faces.get(id);
    if (previous) document.fonts.delete(previous);

    document.fonts.add(face);
    this.faces.set(id, face);

    const entry: FontEntry = { id, label, family, axes };
    this.entries.set(id, entry);

    return entry;
  }
}
