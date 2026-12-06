# Fontex

Variable font tester: text, weight, size and optical size knobs, A/B
compare side by side or overlaid. User-facing overview: `README.md`.

## Commands

```sh
npm install
npm run dev      # dev server
npm run build    # tsc --noEmit, then dist/index.html (single file)
npm test         # vitest: font axis reader, bundled-axes check
```

Stack: Vite 8, TypeScript 7, Vitest 5, `vite-plugin-singlefile`. No
framework and no runtime dependencies: keep it that way unless asked.

## Architecture

- `src/state.ts`: `Store` is the only writer of `State`. A write emits
  `values` (numbers or text moved) or `structure` (knob rows must be
  rebuilt). State saves to `localStorage` (`fontex:state`), debounced.
- `src/ui/panel.ts`: static sections call `sync()` on every change.
  Knob rows (`rebuilt()`) are recreated on `structure` only: a rebuild
  during a drag would kill the drag. Focus survives a rebuild through
  `data-focus-key`.
- `src/ui/knobs.ts`: one row per knob, keyed `font`, `size` or
  `axis:<tag>`. `State.links[key]` (missing means linked) decides
  between one shared lane and an A and a B lane. Store writes land on
  `targets(key, id)`.
- `src/ui/stage.ts`: one `.layer` per variant, repainted at most once
  per frame, writing only the styles that changed. `data-view` on
  `.stage` picks the layout: `off`, `split`, `tint`, `difference`,
  `flip`.
- `src/fonts/axes.ts`: `fvar` reader for sfnt, WOFF and WOFF2.
- `src/fonts/library.ts`: `BUNDLED_FONTS` plus fonts loaded from files
  (`file:<name>`) and URLs (`url:<href>`). Loading an id again swaps
  the face under a new `fontex-<n>` family.

## Invariants

- **True rendering**: a `.layer` is plain DOM text in the real font. No
  canvas, transforms, `will-change`, font-smoothing overrides or paint
  containment on it. Blend modes belong to `Tint` and `Difference`
  only; `Flip` must stay untouched native rendering.
- **Performance**: a knob drag may only write inline styles on the
  layers and sync a few inputs. Baseline: a weight sweep over 2.6k
  characters in both layers holds 60 fps; the input handler takes
  about 0.2 ms.
- **Every axis is a knob**: nothing but `opsz` (its `auto` checkbox)
  and the row order (weight, size, optical size, rest) is special-cased.
- Changing the shape of `State` means bumping `STATE_VERSION`; older
  saved state is dropped, not migrated.

## Recipes and gotchas

- **Add a bundled font**: `npm i -D @fontsource-variable/<slug>`, add
  an entry to `BUNDLED_FONTS`, import its `opsz.css` in `src/main.ts`.
  `npm test` checks the declared axes, order included, against the
  packaged files. Each font adds roughly 0.5 MB to `dist/index.html`.
- **WOFF2 axes** need `DecompressionStream("brotli")`. Node 22 has it
  (the tests rely on it); Chrome 157 doesn't, so the page reports an
  error and asks for a TTF or OTF.
- **`h()` and self-reference**: an element whose listener reads the
  element needs a type annotation, or TS reports a circular type:
  `const el: HTMLInputElement = h("input", { oninput: () => el.value })`.
- **UI changes** are checked in a real browser, both themes. The page
  has a manual light/dark switch: keep it.

## Local preview

On the dev machine `~/public/fontex` links to the main checkout's
`dist/`; `~/MACHINE.md` has the URL. Run `npm run build` there after a
merge to publish.

## Backlog

Remove an item once it ships.

- Requested: toggle the side-by-side split between vertical (columns)
  and horizontal (rows). Rows exist today only as the narrow-stage
  fallback (`@container` rule in `src/styles.css`).
- Requested: resizable side panel that can also dock on the right.
- Open question: serve the live Swinter build so a URL font always
  reloads the latest build.
- Gap: WOFF2 in Chrome needs a bundled Brotli decoder.
- Gap: file-loaded fonts last one session; URL fonts are refetched.
- Gap: bundled fonts are upright only, no italics.
- Untested: narrow-screen layout, the native file picker.
