import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

export default defineConfig(({ mode }) => ({
  base: "./",

  // On the web, inline scripts, styles and fonts: `dist/index.html` is
  // the whole app. The desktop app compiles a folder in instead, and
  // hands the page only the files it asks for
  plugins: [
    svelte({ configFile: false }),
    mode !== "tauri" && viteSingleFile(),
  ],

  // The font core: `?inline` imports the module as a base64 data URL
  assetsInclude: ["**/*.wasm"],
}));
