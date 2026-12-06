import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

// Inline scripts, styles and fonts: `dist/index.html` is the whole app.
export default defineConfig({
  base: "./",
  plugins: [viteSingleFile()],
});
