/** Entry point: open the fonts, restore state, then mount the app. */

// The UI's own fonts
import "@fontsource-variable/geist/wght.css";
import "@fontsource-variable/geist-mono/wght.css";

import "./ui/tokens.css";
import "./ui/base.css";

import { mount } from "svelte";

import App from "./App.svelte";
import { Fonts } from "./fonts/fonts.svelte";
import { InspectStore, loadInspectState } from "./inspect/inspect.svelte";
import { LibraryStore } from "./library/library.svelte";
import { Shell } from "./shell/shell.svelte";

// How long the first paint waits for the saved layers' fonts. A
// web font is back well within it; system fonts take longer to list
// and then swap in under the loading mark.
const RESTORE_GRACE_MS = 600;

async function main(): Promise<void> {
  // First, so the theme is on the page while the fonts load
  const shell = new Shell();

  const fonts = await Fonts.open();
  const inspect = new InspectStore(
    fonts,
    loadInspectState(),
    () => shell.inspectMode,
  );
  const library = new LibraryStore(fonts, inspect);

  const grace = new Promise((done) => setTimeout(done, RESTORE_GRACE_MS));
  await Promise.race([inspect.restored, grace]);

  mount(App, {
    target: document.getElementById("app")!,
    props: { app: { shell, fonts, inspect, library } },
  });
}

void main();
