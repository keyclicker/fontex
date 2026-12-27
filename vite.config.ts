import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

export default defineConfig(({ mode }) => ({
  base: "./",

  // On the web, inline scripts, styles and fonts: `dist/index.html` is
  // the whole app. The desktop app has a folder to serve instead, and
  // reads from it only what it needs
  plugins: [
    svelte({ configFile: false }),
    mode !== "desktop" && viteSingleFile(),
  ],

  // The font core: `?inline` imports the module as a base64 data URL
  assetsInclude: ["**/*.wasm"],

  // Which is a chunk of its own on the desktop, of 520 kB
  build: { chunkSizeWarningLimit: 600 },
}));
