# Fontex

Variable font explorer: Svelte 5, TypeScript, Vite, and a Rust font
reader compiled to WebAssembly. The desktop app wraps the same UI in
Electron. Overview: `README.md`.

## Workflow

- Before a PR: `npm run build` (runs `svelte-check`) and `npm test`
  pass. Run them here: CI runs for a release only, never for a push or
  a PR.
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
- Every npm script builds the core first (`scripts/build-core.mjs`):
  it needs `cargo` with the `wasm32-unknown-unknown` target, and
  `wasm-bindgen` at the version `core/Cargo.lock` pins (`PATH` or
  nix). A bump of `wasm-bindgen` changes both.
- A saved state that changes shape gets a version bump, no migration.
- A new action gets a command in `src/keys/commands.ts`, never a key
  listener of its own; its control shows `shortcut(id)`. Then
  `npm run sync:keys` for the README tables.
- A font face that comes and goes is registered from its bytes
  (`fetchFace`), not its URL: Chromium keeps the file otherwise.
- `src/` stays free of Electron, and `desktop/` small: a feature goes
  into the UI, for the web and the desktop alike.
- After editing `desktop/` or what it relies on: `npm run desktop`,
  in both themes, and `npm run smoke:desktop`. A change that may hold
  memory: `npm run measure:memory`, before and after.
- Never change the desktop app's origin (`app://fontex`), its
  `productName` or `appId`: the user's data hangs on them.
- No Chromium switch that touches how text is drawn; any other needs a
  measured effect and a line that says it.
- `desktop/icons/` is written by `npm run sync:icons` from `icon.svg`.
- `~/public/fontex` links to the main checkout's `dist/`. Rebuild
  there after a merge.

## Releasing

Only when asked to.

1. In a PR: `npm version <version> --no-git-tag-version`, and the same
   version in `docs/images/badge-version.svg`.
2. Once merged, a dry run: `gh workflow run release.yml`. It checks,
   packages and tries the app on every system, and leaves the packages
   as artifacts.
3. Tag the commit on `master` and push the tag: `v<version>`, equal to
   `package.json`'s. The same run then drafts a release.
4. Write what is new on top of the draft's notes. Publishing it is up
   to the owner.

If a run fails there is no release. Fix it in a PR, delete the tag, and
tag the new commit.
