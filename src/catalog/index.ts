/**
 * Font catalog: one library over every place fonts come from, plus
 * what the user thinks of them. No UI in here.
 *
 * @example
 * const { catalog, userData, system } = await openCatalog();
 * await catalog.refresh();
 *
 * // A list row, drawn in its own font
 * const [family] = catalog.search({ text: "inter" });
 * row.style.fontFamily = `"${catalog.preview(family)}"`;
 *
 * // The Compare stage
 * const font = await catalog.load(family.id);
 * restyle(layer, fontCss(font, { wght: 500, opsz: 20 }));
 *
 * // System fonts, from a click handler
 * button.onclick = () => void system.connect();
 *
 * userData.setVerdict(family.id, "liked");
 */

import { BundledSource } from "./bundled";
import { Catalog } from "./catalog";
import { GoogleSource } from "./google";
import { RegistrySource } from "./registry";
import { SystemSource } from "./system";
import { UserSource } from "./user";
import {
  LocalUserDataStorage,
  UserData,
  type UserDataStorage,
} from "./userdata";

export { BundledSource, DEFAULT_FONT_ID } from "./bundled";
export { Catalog, type Query } from "./catalog";
export { GoogleSource } from "./google";
export { RegistrySource } from "./registry";
export { REGISTRY, type RegistryEntry } from "./registry-fonts";
export { fontCss, knobAxes, snapToAxis } from "./style";
export { type ListingProgress, SystemSource } from "./system";
export {
  CATEGORIES,
  type Category,
  type Family,
  type FontAxis,
  type FontSource,
  type LoadedFont,
  type SourceStatus,
} from "./types";
export { UserSource } from "./user";
export {
  type FontList,
  LocalUserDataStorage,
  UserData,
  type UserDataStorage,
  type Verdict,
} from "./userdata";

/** The catalog with its standard sources, and the handles a UI needs. */
export interface OpenCatalog {
  catalog: Catalog;
  userData: UserData;

  /** For its permission flow: `status()` and `connect()`. */
  system: SystemSource;

  /** For `addFile()` and `addUrl()`. */
  user: UserSource;
}

/**
 * Build the standard catalog: registry, Google Fonts, system, user
 * and bundled fonts. Nothing is listed yet: call `catalog.refresh()`.
 *
 * @param storage - Where user data lives; `localStorage` by default.
 */
export async function openCatalog(
  storage: UserDataStorage = new LocalUserDataStorage(),
): Promise<OpenCatalog> {
  const userData = await UserData.open(storage);
  const system = new SystemSource();
  const user = new UserSource();

  const catalog = new Catalog(
    [
      new RegistrySource(),
      new GoogleSource(),
      system,
      user,
      new BundledSource(),
    ],
    userData,
  );

  return { catalog, userData, system, user };
}
