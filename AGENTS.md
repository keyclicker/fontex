# Fontex

Variable font explorer: Svelte 5, TypeScript, Vite, and a Rust font
reader compiled to WebAssembly. Overview: `README.md`.

## Workflow

- Before a PR: `npm run build` (runs `svelte-check`) and `npm test`
  pass.
- Check UI changes in a real browser, in both themes.
- Build UI from `src/ui/`: its tokens, icons and components, one
  component per job.
- Reach fonts through `Fonts` (`src/fonts/fonts.svelte.ts`) only.
  `src/catalog/` stays free of Svelte and of UI.
- Whatever draws in a family's own font claims it with `Fonts.claim`,
  or the font may be released under it. `FontSample` and
  `CompareStore` do.
- After editing `src/catalog/registry-fonts.ts`:
  `npm run check:registry`.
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
- `~/public/fontex` links to the main checkout's `dist/`. Rebuild
  there after a merge.
