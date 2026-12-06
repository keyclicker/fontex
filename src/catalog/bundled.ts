/**
 * Bundled fonts: the families inlined into the page, so the app has
 * something to show offline.
 *
 * Their `@font-face` rules come from the `opsz.css` imports in
 * `main.ts`; this source only describes them. Ids match the Compare
 * tool's (`bundled:inter`).
 */

import { BUNDLED_FONTS } from "../fonts/library";
import { warmUp } from "./faces";
import { familyId } from "./names";
import { faceStyles, knobAxes, namedWeights } from "./style";
import type { Family, FontSource, LoadedFont, SourceStatus } from "./types";

export const BUNDLED_SOURCE_ID = "bundled";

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
      weights: namedWeights([...font.axes]),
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

  preview(family: Family): string {
    const font = BUNDLED_FONTS.find(
      (candidate) => familyId(this.id, candidate.slug) === family.id,
    );

    return font?.family ?? "";
  }
}
