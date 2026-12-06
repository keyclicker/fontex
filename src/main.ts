/** Entry point: restore fonts and state, then mount the app. */

// The UI's own fonts
import "@fontsource-variable/geist/wght.css";
import "@fontsource-variable/geist-mono/wght.css";

// One `opsz.css` per entry of `BUNDLED_FONTS`
import "@fontsource-variable/inter/opsz.css";
import "@fontsource-variable/literata/opsz.css";
import "@fontsource-variable/source-serif-4/opsz.css";

import "./ui/tokens.css";
import "./ui/base.css";

import { mount } from "svelte";

import App from "./App.svelte";
import { CompareStore, loadCompareState } from "./compare/compare.svelte";
import { FontLibrary } from "./fonts/library";
import { Shell } from "./shell/shell.svelte";

async function main(): Promise<void> {
  // First, so the theme is on the page while the fonts load
  const shell = new Shell();

  const library = new FontLibrary();
  const saved = loadCompareState();

  // Fetch URL fonts first, so saved variants find them in the library
  if (saved) saved.fontUrls = await reloadFonts(library, saved.fontUrls);

  const compare = new CompareStore(library, saved);

  mount(App, {
    target: document.getElementById("app")!,
    props: { shell, compare },
  });
}

/** Fetch each URL font again; return the URLs that still work. */
async function reloadFonts(
  library: FontLibrary,
  urls: string[],
): Promise<string[]> {
  const results = await Promise.allSettled(
    urls.map((url) => library.addUrl(url)),
  );

  return urls.filter((_, i) => results[i].status === "fulfilled");
}

void main();
