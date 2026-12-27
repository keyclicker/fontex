import { defineConfig } from "vite";

/** Bundles the desktop app's main process into `desktop/dist/main.js`. */
export default defineConfig({
  build: {
    ssr: "desktop/main.ts",
    outDir: "desktop/dist",
    target: "node24",

    rolldownOptions: { external: ["electron"] },
  },
});
