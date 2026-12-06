import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

// Inline scripts, styles and fonts: `dist/index.html` is the whole app.
export default defineConfig({
  base: "./",
  plugins: [svelte({ configFile: false }), viteSingleFile()],

  // The font core: `?inline` imports the module as a base64 data URL
  assetsInclude: ["**/*.wasm"],
});
