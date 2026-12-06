# Fontex

Variable font explorer. Three modes, switched from the top bar:

- **Library**: the font catalog. Browse, like, list and annotate
  2,000+ families, each drawn in its own font.
- **Compare**: text, weight, size and optical size knobs, with A/B
  compare split or overlaid.
- **Glyphs**: glyph outlines. Not built yet.

```sh
npm install
npm run dev             # dev server
npm run check           # svelte-check: types of .svelte and .ts
npm run build           # check, then write dist/index.html
npm test                # catalog, store and font reader tests
npm run build:core      # the font core: Rust to WebAssembly
npm run test:core       # the font core's own tests (cargo test)
npm run sync:google     # refresh the Google Fonts snapshot
npm run check:registry  # fetch every registry font, check its axes
```

Svelte 5, TypeScript, Vite; the font reader is Rust, compiled to
WebAssembly. `dist/index.html` is the whole app: scripts, styles, the
bundled fonts, the font core and the Google Fonts listing are
inlined. Web fonts are fetched when a family is shown.

`dev`, `check`, `build` and `test` build the font core first, so they
need Rust: see [Font core](#font-core).

## Fonts

One catalog serves every mode. `src/catalog/` is a framework-agnostic
data layer, exported from `src/catalog/index.ts`; `Fonts` in
`src/fonts/fonts.svelte.ts` is its reactive face, and the one way the
UI reaches a font.

| Source       | What                                               |
| ------------ | -------------------------------------------------- |
| Curated      | `registry-fonts.ts`: full upstream builds          |
| Google Fonts | 1,961 families from `google-fonts.json`            |
| System       | Installed fonts, via the Local Font Access API     |
| My fonts     | Files (session only) and URLs (fetched on reload)  |
| Built in     | Inter, Literata, Source Serif 4, inlined           |

- **Curated wins**: a registry family replaces the Google one it
  names. Inter is the full upstream build, not Google's cut.
- **Snapshot**: `npm run sync:google` rewrites `google-fonts.json`
  from Google's font metadata and the `google/fonts` repo (licences);
  commit the result.
- **Registry**: `npm run check:registry` fetches each file and checks
  CORS and the declared axes. Run it after editing the registry.
- **System fonts** need Chromium, HTTPS or localhost, and a click on
  `Grant access`. The listing reads every font file: seconds, with a
  progress bar, and again on each load.
- **Previews**: a list row asks for a subset holding only the
  characters it shows, batched per stylesheet. A row that scrolls
  past asks for nothing.
- **User data**: a verdict (liked, disliked), a note and named lists
  per family, in `localStorage`.

## Font core

`core/` reads a font file into plain data. It is a Rust crate on
Google's `fontations` (`read-fonts`, `skrifa`), the parser Chrome
uses, compiled to WebAssembly; `src/core/` is its TypeScript face.

```ts
import { readFont } from "./core";

const info = await readFont(bytes, { face: 0 });
```

| Part        | What                                                  |
| ----------- | ----------------------------------------------------- |
| `container` | TTF, OTF, TTC, WOFF or WOFF2; faces; outlines; tables |
| `names`     | Family, style, version, designer, licence and more    |
| `metrics`   | Units per em, line metrics of `hhea` and `OS/2`,      |
|             | x-height, cap height, underline, weight, bounding box |
| `axes`      | Variation axes with the font's names for them         |
| `instances` | Named instances and their coordinates                 |
| `features`  | `GSUB` and `GPOS` features: name, one-line            |
|             | description, on by default or not                     |
| `coverage`  | Every mapped code point, as ranges                    |
| `warnings`  | Tables that were there but unreadable                 |

- **Types** are generated from the Rust model (`core/src/model.rs`),
  doc comments included: change them there.
- **Errors**: a damaged or cut file rejects with `FontReadError`
  (`not-a-font`, `malformed`, `no-such-face`), never a crash.
- **WOFF2** is unpacked in the core, Brotli included: no
  `DecompressionStream` needed.
- **Lazy**: the module is 382 KiB (160 KiB gzipped), carried as base64
  inside `dist/index.html` and instantiated on the first `readFont`.
  Reading a web font takes about a millisecond.
- **Feature names**: a stylistic set or character variant uses the
  font's own name; registered features get theirs from
  `core/src/feature_registry.rs`.
- **Native**: without the `wasm` feature the crate is plain Rust,
  `fontex_core::read_font(&bytes, face)`, for a desktop backend.
  `cargo run --example dump -- font.ttf` prints the same JSON.

Building it needs `cargo` with the `wasm32-unknown-unknown` target
(`rustup target add wasm32-unknown-unknown`) and the `wasm-bindgen`
CLI at the version `core/Cargo.lock` pins, from `PATH` or from
nixpkgs. `scripts/build-core.mjs` finds them, says what is missing,
and writes `src/core/pkg/` (not committed). The test fonts in
`core/tests/fixtures/` are made by `make.py` there.

The app does not use the core yet: axes still come from
`src/fonts/axes.ts`.

## Library

- **Sidebar**: sources with their state, then `Liked`, `Disliked` and
  named lists. Lists are made, renamed and deleted there.
- **Toolbar**: search, category, variable only, order; preview text
  and size. An empty preview text shows each family's name.
- **List**: virtualized. Arrow keys move the selection. A row's
  buttons like, dislike or list the family; a note shows as an icon.
- **Detail pane**: specimen, facts, the note, list membership, and
  `Compare as A` / `Compare as B`. B turns the comparison on.

## Compare

- **Rendering**: the sample is plain DOM text in the real font. No
  canvas, transforms or forced smoothing, and none of the UI's own
  type settings. Knobs write `font-variation-settings`, `font-weight`,
  `font-style`, `font-size` and `font-optical-sizing`, at most once
  per frame, and never recreate an element.
- **A/B**: each knob holds a value per variant. The link button on a
  knob shares one value; unlinked, the knob splits into two lanes.
- **Font picker**: type to search the whole catalog; arrows, Enter
  and Escape work. Recent and liked families come first, disliked
  last. The font loads, then lands on A, B or both, as the knob is
  linked. A and B come back after a reload.
- **Static families**: the weight knob snaps to the weights the
  family has, italic is a switch. Nothing is synthesized; a missing
  style is named under the knob.
- **Split**: `Columns` puts A left of B, `Rows` puts A above B. A
  stage under 720px wide shows rows either way. Column A is a whole
  number of pixels wide, so both sides rasterize alike.
- **Overlay**: `Tint` and `Difference` blend the two layers, which may
  cost subpixel antialiasing. `Flip` shows one at a time, untouched;
  `X` flips.
- **Own fonts**: load a file (button or drop) or a URL. Axes come
  from the font's `fvar` table, so every axis gets a knob.
- **Panel**: drag the line beside it to resize (arrow keys work too);
  the button in the top bar docks it left or right. Sections collapse.

## Shell

- The mode is the route, `#/library` or `#/compare`, and comes back
  after a reload. So do the theme and the panel side.
- Made for a desktop window, 800px wide or more.
- Saved state is versioned per store (`src/persist.ts`). A shape
  change bumps the version; the old state is dropped, not migrated.

## Known gaps

Both go away once the catalog reads fonts with the font core:

- **WOFF2** files of your own need a browser whose
  `DecompressionStream` knows Brotli. TTF, OTF and WOFF work
  everywhere.
- **Font collections** (`.ttc`) among the system fonts have unknown
  axes: they render, without axis knobs.

## UI kit

`src/ui/` is the design system: one component per job, used by every
mode.

| File                               | What                              |
| ---------------------------------- | --------------------------------- |
| `tokens.css`                       | Colours, type, spacing, sizes     |
| `icons.ts`, `Icon`, `Spinner`      | The icon set (Lucide); busy mark  |
| `Button`, `IconButton`             | Actions and toggles               |
| `Segmented`, `Tabs`, `NavItem`     | Pick a value; switch a view       |
| `Slider`, `NumberField`            | A number, by drag or exact        |
| `TextField`, `TextArea`, `Select`  | Text and choices                  |
| `FontPicker`, `FontSample`         | Pick a family; text in its font   |
| `VirtualList`, `list-keys.ts`      | Long lists; their arrow keys      |
| `Popover`, `tooltip`, `Tooltip`    | Floating boxes and hints          |
| `PanelLayout`, `PanelSection`      | Resizable side panel, its blocks  |
| `Empty`, `Progress`, `Tag`, `Kbd`  | Empty states, progress, labels    |
| `SystemAccess`                     | The system fonts permission step  |

The UI is set in Geist and Geist Mono. Both themes are defined in
`tokens.css`; the switch is in the top bar.

## Layout

| Path               | What                                      |
| ------------------ | ----------------------------------------- |
| `src/shell/`       | Top bar, modes and routes, drop zone      |
| `src/ui/`          | Design tokens and shared components       |
| `src/catalog/`     | Font sources, search, user data. No UI    |
| `src/fonts/`       | `Fonts`, the reactive catalog; `fvar`     |
| `core/`            | Font core: the Rust crate and its tests   |
| `src/core/`        | Font core: `readFont` and its types       |
| `src/library/`     | Library mode: store, sidebar, list, pane  |
| `src/compare/`     | Compare mode: store, panel, knobs, stage  |
| `src/persist.ts`   | Versioned state in `localStorage`         |
| `scripts/`         | Snapshot writer, font core build          |
| `tests/`           | Catalog, store and font reader tests      |

## License

[AGPL-3.0-only](LICENSE). Bundled fonts (Geist, Geist Mono, Inter,
Literata, Source Serif 4) are under the SIL Open Font License 1.1.
Icons are [Lucide](https://lucide.dev), ISC.

<!-- SPDX-License-Identifier: AGPL-3.0-only -->
