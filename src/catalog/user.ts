/**
 * User fonts: files and URLs loaded by hand.
 *
 * Does what `FontLibrary.addFile`/`addUrl` do for the Compare tool,
 * as a catalog source. File fonts last for the session; whoever wants
 * URL fonts back after a reload calls {@link UserSource.addUrl}
 * again.
 */

import { readAxes } from "../fonts/axes";
import { Emitter } from "./emitter";
import { addFace } from "./faces";
import { familyId } from "./names";
import { knobAxes, weightDescriptor } from "./style";
import type { Family, FontSource, LoadedFont, SourceStatus } from "./types";

export const USER_SOURCE_ID = "user";

interface UserFont {
  family: Family;
  loaded: LoadedFont;
  face: FontFace;
}

/** Fonts the user brought: dropped, picked or fetched from a URL. */
export class UserSource implements FontSource {
  readonly id = USER_SOURCE_ID;
  readonly label = "Your fonts";

  private readonly fonts = new Map<string, UserFont>();
  private readonly changes = new Emitter();
  private serial = 0;

  async status(): Promise<SourceStatus> {
    return "ready";
  }

  /** In load order. */
  async list(): Promise<Family[]> {
    return [...this.fonts.values()].map((font) => font.family);
  }

  /**
   * Load a font from a picked or dropped file. Its id is the file
   * name, so the same file keeps its likes and notes.
   *
   * @throws {FontFormatError} If the file isn't a usable font.
   */
  async addFile(file: File): Promise<Family> {
    return this.register(file.name, file.name, await file.arrayBuffer());
  }

  /**
   * Fetch a font; `url` may be relative to the page. Its id is the
   * resolved URL.
   *
   * @throws If the fetch fails or the file isn't a usable font.
   */
  async addUrl(url: string): Promise<Family> {
    const resolved = new URL(url, location.href);

    // Skip the HTTP cache: a rebuilt font must show up on reload
    const response = await fetch(resolved, { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const name = resolved.pathname.split("/").pop() || resolved.host;

    return this.register(
      resolved.href,
      decodeURI(name),
      await response.arrayBuffer(),
    );
  }

  async load(family: Family): Promise<LoadedFont> {
    const font = this.fonts.get(family.id);
    if (!font) throw new Error(`${family.name} isn't loaded: add it again`);

    return font.loaded;
  }

  preview(family: Family): string {
    return this.fonts.get(family.id)?.loaded.family ?? "";
  }

  subscribe(listener: () => void): () => void {
    return this.changes.subscribe(listener);
  }

  /**
   * Register font bytes. Loading the same file or URL again swaps the
   * face, so a rebuilt font replaces the old one.
   *
   * @param key - What makes this font the same one next time.
   */
  private async register(
    key: string,
    name: string,
    bytes: ArrayBuffer,
  ): Promise<Family> {
    const id = familyId(this.id, key);
    const axes = await readAxes(bytes);

    // A fresh CSS family makes the browser restyle on replacement
    const cssName = `fontex-user-${++this.serial}`;
    const face = await addFace(cssName, bytes, {
      weight: weightDescriptor(axes),
    });

    const previous = this.fonts.get(id);
    if (previous) document.fonts.delete(previous.face);

    const family: Family = {
      id,
      source: this.id,
      name,
      axes,
      weights: [],
      italics: [],
    };
    const loaded = { id, label: name, family: cssName, axes: knobAxes(family) };

    this.fonts.set(id, { family, loaded, face });
    this.changes.emit();

    return family;
  }
}
