# Fontex

Variable font explorer: Svelte 5, TypeScript, Vite, and a Rust font
reader compiled to WebAssembly. Overview: `README.md`.

## Workflow

- Before a PR: `npm run build` (runs `svelte-check`) and `npm test`
  pass.
- Check UI changes in a real browser, in both themes.
- Build UI from `src/ui/`: its tokens, icons and components, one
  component per job.
- No font to explore is compiled into the app: every one comes from
  the catalog. The app imports only Geist (the UI's fonts);
  `@fontsource-variable/inter` is for tests alone (`interFile`).
- Reach fonts through `Fonts` (`src/fonts/fonts.svelte.ts`) only.
  `src/catalog/` stays free of Svelte and of UI.
- Whatever draws in a family's own font claims it with `Fonts.claim`,
  or the font may be released under it. `FontSample` and
  `InspectStore` do.
- After editing `src/catalog/registry-fonts.ts`:
  `npm run check:registry`.
- `src/catalog/fontex-db.json` is written by `npm run sync:db`, at a
  pinned commit of fontex-db. Correct a class or a note there, never
  here.
- `src/inspect/unicode-blocks.json` is written by
  `npm run sync:unicode`: run it after a new Unicode version.
- `src/shell/wordmark.json`, the logo's outlines, is written by
  `npm run sync:wordmark` (needs `uv`). Never edit it by hand.
- Font information reaches the UI through `Fonts.info` or
  `InspectStore.info`, never `readFont`. Ask for `whole` only where
  every character shows: it downloads.
- Text in a family's font names it through `fontStack` or `fontCss`
  with its `FontState`, never a bare family: the marks stand in for
  loading and missing characters, not the browser's fallback.
- Text in a layer's font is styled with `styled` (`restyle.ts`):
  once per frame, changed values only.
- Read font files through `readFont` (`src/core/`) only. Its types
  come from `core/src/model.rs`: edit the Rust, never `src/core/pkg/`.
- After editing `core/`: `npm run test:core`, `cargo fmt` and
  `cargo clippy --all-targets` in `core/`. New test fonts come from
  `core/tests/fixtures/make.py`, not from the web.
- `src-tauri/` is the desktop app. After editing it: `cargo fmt` and
  `cargo clippy --all-targets` there. Reach its commands through
  `src/catalog/native-fonts.ts` and `src/shell/native-window.ts` only.
- Every npm script builds the core first (`scripts/build-core.mjs`):
  it needs `cargo` with the `wasm32-unknown-unknown` target, and
  `wasm-bindgen` at the version `core/Cargo.lock` pins (`PATH` or
  nix). A bump of `wasm-bindgen` changes both.
- A saved state that changes shape gets a version bump, no migration.
- A new action gets a command in `src/keys/commands.ts`, never a key
  listener of its own; its control shows `shortcut(id)`. Then
  `npm run sync:keys` for the README tables.
- `~/public/fontex` links to the main checkout's `dist/`. Rebuild
  there after a merge.
