/** The application menu. */

import { Menu } from "electron";

/**
 * macOS needs a menu for the shortcuts every app has: copy and paste,
 * close, hide, quit. Elsewhere the window works without one, so there
 * is none.
 *
 * The app's own commands stay in the page's keymap
 * (`src/keys/commands.ts`), which leaves these combos alone.
 */
export function appMenu(): Menu | null {
  if (process.platform !== "darwin") return null;

  return Menu.buildFromTemplate([
    { role: "appMenu" },
    { role: "fileMenu" },
    { role: "editMenu" },
    { label: "View", submenu: [{ role: "togglefullscreen" }] },
    { role: "windowMenu" },
  ]);
}
