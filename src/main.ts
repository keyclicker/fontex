/** Entry point: open the fonts, restore state, then mount the app. */

// The UI's own fonts
import "@fontsource-variable/geist/wght.css";
import "@fontsource-variable/geist-mono/wght.css";

// One `opsz.css` per entry of the catalog's `BUNDLED_FONTS`
import "@fontsource-variable/inter/opsz.css";
import "@fontsource-variable/literata/opsz.css";
import "@fontsource-variable/source-serif-4/opsz.css";

import "./ui/tokens.css";
import "./ui/base.css";

import { mount } from "svelte";

import App from "./App.svelte";
import { CompareStore, loadCompareState } from "./compare/compare.svelte";
import { Fonts } from "./fonts/fonts.svelte";
import { LibraryStore } from "./library/library.svelte";
import { Shell } from "./shell/shell.svelte";

// How long the first paint waits for the fonts saved in Compare. A
// web font is back well within it; system fonts take longer to list
// and then swap in under the loading mark.
const RESTORE_GRACE_MS = 600;

async function main(): Promise<void> {
  // First, so the theme is on the page while the fonts load
  const shell = new Shell();

  const fonts = await Fonts.open();
  const compare = await CompareStore.open(fonts, loadCompareState());
  const library = new LibraryStore(fonts);

  const grace = new Promise((done) => setTimeout(done, RESTORE_GRACE_MS));
  await Promise.race([compare.restored, grace]);

  mount(App, {
    target: document.getElementById("app")!,
    props: { app: { shell, fonts, compare, library } },
  });
}

void main();
