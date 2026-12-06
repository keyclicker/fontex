/**
 * User fonts: files and URLs loaded by hand.
 *
 * File fonts last for the session; whoever wants URL fonts back after
 * a reload calls {@link UserSource.addUrl} again.
 */

import { type FontInfo, readFont } from "../core";
import { Emitter } from "./emitter";
import { addFace } from "./faces";
import { axisRanges, mergeInfo } from "./info";
import { familyId } from "./names";
import { knobAxes, weightDescriptor } from "./style";
import type {
  FaceInfo,
  Family,
  FontSource,
  LoadedFont,
  PreviewFont,
  SourceStatus,
} from "./types";

export const USER_SOURCE_ID = "user";

interface UserFont {
  family: Family;
  loaded: LoadedFont;
  face: FontFace;

  /** What its file said when it was added. */
  info: FontInfo;
}

/** Fonts the user brought: dropped, picked or fetched from a URL. */
export class UserSource implements FontSource {
  readonly id = USER_SOURCE_ID;
  readonly label = "My fonts";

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
   * name, so the same file keeps its rating and notes.
   *
   * @throws {FontReadError} If the file isn't a usable font.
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

  /** A user font is one file, read when it was added. */
  async info(family: Family): Promise<FaceInfo> {
    const font = this.fonts.get(family.id);
    if (!font) throw new Error(`${family.name} isn't loaded: add it again`);

    return mergeInfo([font.info]);
  }

  /** A user font is on the page from the moment it is listed. */
  preview(family: Family): PreviewFont {
    const font = this.fonts.get(family.id);

    return font
      ? { family: font.loaded.family, state: "ready" }
      : { family: "", state: "failed" };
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
    // Of a collection the browser registers the first face: so do we
    const info = await readFont(bytes);
    const axes = axisRanges(info.axes);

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

    this.fonts.set(id, { family, loaded, face, info });
    this.changes.emit();

    return family;
  }
}
