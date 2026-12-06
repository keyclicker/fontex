/** Entry point: restore fonts and state, then mount the UI. */

// One `opsz.css` per entry of `BUNDLED_FONTS`
import "@fontsource-variable/inter/opsz.css";
import "@fontsource-variable/literata/opsz.css";
import "@fontsource-variable/source-serif-4/opsz.css";
import "./styles.css";

import { FontLibrary } from "./fonts/library";
import { loadState, Store } from "./state";
import { createDivider } from "./ui/divider";
import { restyle } from "./ui/dom";
import { installDropZone } from "./ui/dropzone";
import { createPanel } from "./ui/panel";
import { createStage } from "./ui/stage";

async function main(): Promise<void> {
  const library = new FontLibrary();
  const saved = loadState();

  // Fetch URL fonts first, so saved variants find them in the library
  if (saved) saved.fontUrls = await reloadFonts(library, saved.fontUrls);

  const store = new Store(library, saved);

  // Page-level choices go on the root, for the styles to pick up
  const applyChrome = (): void => {
    const root = document.documentElement;
    const { theme, panelSide, panelWidth } = store.state;

    root.dataset.theme = theme;
    root.dataset.panelSide = panelSide;
    restyle(root, { "--panel-width": `${panelWidth}px` });
  };

  store.subscribe(applyChrome);
  applyChrome();

  document.body.append(
    createPanel(store),
    createDivider(store),
    createStage(store),
  );
  installDropZone((file) => void store.addFontFile(file));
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
