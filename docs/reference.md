# fontex reference

Variable font explorer. Four modes, switched from the top bar:

- **Library**: the font catalog. Browse, rate, list and annotate
  2,000+ families, each drawn in its own font.
- **Font**: one font up close, the selected layer. Text, weight,
  size and optical size knobs, OpenType features to switch, the
  font's names and metrics.
- **Compare**: up to four fonts in running text, split or overlaid,
  aligned and matched in size.
- **Characters**: every character the fonts cover, side by side or
  overlaid, filtered by whether every font has them.

Font, Compare and Characters are three views of one state: the
layers, a list of fonts like a design tool's, each with its axis
values and features, and the sample text. A switch between them
changes the view, never what is selected.

```sh
npm install
npm run dev             # dev server
npm run check           # svelte-check: types of .svelte and .ts
npm run build           # check, then write dist/index.html
npm test                # catalog, stores, keymap and font reader tests
npm run build:core      # the font core: Rust to WebAssembly
npm run test:core       # the font core's own tests (cargo test)
npm run sync:google     # refresh the Google Fonts snapshot
npm run sync:db         # refresh the fontex-db snapshot
npm run sync:keys       # rewrite the shortcut tables in README.md
npm run sync:unicode    # refresh the Unicode block list
npm run sync:wordmark   # redraw the wordmark from Jost (needs uv)
npm run desktop         # the desktop app; see Desktop app
npm run sync:marks      # rewrite the missing and pending marks (uv)
npm run check:registry  # fetch every registry font, check its axes
```

Svelte 5, TypeScript, Vite; the font reader is Rust, compiled to
WebAssembly. `dist/index.html` is the whole app: scripts, styles, the
UI's own fonts, the font core, the Google Fonts listing and the
fontex-db snapshot are inlined. No font to explore is: every one comes
from the catalog, fetched when a family is shown and stored once it is
opened; see [Caching](#caching).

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

- **Curated wins**: a registry family replaces the Google one it
  names. Inter is the full upstream build, not Google's cut.
- **Snapshot**: `npm run sync:google` rewrites `google-fonts.json`
  from Google's font metadata and the `google/fonts` repo (licences);
  commit the result.
- **Registry**: `npm run check:registry` fetches each file and checks
  CORS and the declared axes. Run it after editing the registry.
- **System fonts** need the desktop app; or Chromium, HTTPS or
  localhost, and a click on `Grant access`. The first listing reads
  every font file: seconds, with a progress bar. Later ones don't.
  A file that can't be read costs its font the axes, not the listing.
- **Previews**: a list row asks for a subset holding only the
  characters it shows, in the one style it draws, batched per
  stylesheet. A row that scrolls past asks for nothing, and a style
  asked for once is never asked again.
- **Same look, whole or not**: a row draws a family's default
  instance at the chosen weight and italic, every axis at the
  default the listing gives. A Google preview subset is that
  instance, so the hand-over to the whole family, once it is stored
  or opened, moves nothing.
- **User data**: a rating of one to five stars, a note and named
  lists per family, in `localStorage`. The document is versioned, and
  one from an older version is migrated when it is opened, not
  dropped. An entry for a family no source lists, such as a dropped
  file's, stays in it unseen.

## Classes and notes

What a family is beyond its files comes from
[fontex-db](https://github.com/keyclicker/fontex-db): its class, what
it is based on or inspired by, what is similar, and a note written by
a model. `src/catalog/db.ts` reads it.

- **Snapshot**: `npm run sync:db` rewrites `fontex-db.json` from the
  newest commit of the database, or from the one given:
  `npm run sync:db -- <commit>`. It holds every class, and of each
  note its first line, its label, the family tree with the page behind
  each link, and the names of similar families: about 250 bytes a
  note, 75 gzipped.
- **On demand**: the text of a note is fetched from jsDelivr once the
  detail pane rests on its family, at the snapshot's own commit, and
  stored in IndexedDB, `fontex-notes`, through a second `FontCache`.
  Offline, a note never read says so and can be asked for again; the
  tree and the names show anyway.
- **Matching**: a family gets the record of its name, whatever source
  lists it; a curated family that replaces a Google one takes that
  one's. The catalog sets `Family.record` and the facts that come
  with it: its class, whether it is monospaced or a symbol font.
- **Family tree**: goes up four steps. A typeface reached twice is
  explained once, where it stands closest, and nothing leads back to
  where it started. One the catalog has is drawn in its own font and
  opens on a click; any other is a name and a year.

## Real fonts only

Text set in a family's font is drawn in that font or not at all: no
system or default font stands in, for the text or for a character.
Rows, the specimen, the font picker and the stage share one
mechanism, in `src/catalog/marks.ts`.

- **Marks**: every font stack ends in a mark font instead of the
  browser's fallback. `fontex-pending` holds a character's place,
  blank, while a face it needs is on its way; `fontex-missing`
  draws a faint dashed box, like the character grid's, for a
  character the font lacks. Each maps every code point onto one
  glyph: a few hundred bytes, written by `npm run sync:marks`.
- **Loading**: a text is `loading` until its source has registered
  every face it needs (a Google row: until each of its characters
  came in a subset) and the page has fetched them
  (`document.fonts.check`). Meanwhile it sits on a quiet band, blank
  where its font hasn't come, so the layout keeps its place.
  Characters a new preview text adds are loading, never missing.
- **Could not load**: a font that can't be had says so in plain
  words; it is asked for again after 30 seconds.
- **Baseline**: the browser takes a line's height and baseline from
  the first font of the stack that has a space. Every preview subset
  asks for one, or a subset without it would hand the line to the
  next font, and the row would jump once a fuller subset came in.

## Caching

Four things are held on to, each with its own bound. `src/catalog/`
has them: `memory.ts`, `cache.ts`, `system.ts`, and the one policy
they share in `eviction.ts`.

| What         | Where                     | Bound                       |
| ------------ | ------------------------- | --------------------------- |
| Loaded fonts | The page, as `FontFace`s  | 8 MB, and 400 preview faces |
| Font files   | IndexedDB, `fontex-fonts` | 100 MB, kept fonts aside    |
| System fonts | `localStorage`            | One record per family       |
| Notes        | IndexedDB, `fontex-notes` | 8 MB: thousands of them     |

- **In use is never released.** A view claims the families it shows:
  the layers in every mode, every row and the detail pane in the
  Library. A family on a layer is claimed in either mode.
  Past the bound the rest goes, least recently used first, a moment
  after the font that tipped it came in.
- **Stored**: a family put on a layer, given three stars or more,
  or put on a list. The Latin files come with it; a file for another
  script is added once a sample needs it. A row scrolled past stores
  nothing.
- **Kept**: families with three stars or more, or on a list, are
  never evicted and don't count toward the 100 MB. The others go
  beyond it, least recently used first; the layers' fonts stay.
- **Offline**: a stored family loads from the cache alone, no request
  made. Library rows of stored families draw with those files.
- **System fonts**: what reading a family's files taught is
  remembered by the names of its faces, so only a family that gained,
  lost or renamed a face is read again. A variable family's files are
  read when it loads, which also notices one swapped under the same
  names.
- **Storage**, at the foot of the Library sidebar, shows what is
  stored and clears it: `Clear other` drops what isn't kept, the
  fontex-db notes among it, `Clear all` the kept files and the system
  listing too. Ratings, lists and your own notes stay either way.
- **Behind interfaces**: `FontCacheStorage` and `DocumentStorage`, for
  tests, and for another place to keep them. No service worker: the
  app runs from one file.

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
  inside `dist/index.html` and instantiated on the first `readFont`:
  the app makes it once the page has painted and is idle. Reading a
  web font takes about a millisecond.
- **Collections**: `readFaces` describes every face of a file.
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
`core/tests/fixtures/` are made by `make.py` there. Tests that need a
real web font read Inter's subsets from `@fontsource-variable/inter`,
a package for tests alone.

## Font information

`catalog.info(id, style)` describes one face of a family, whatever
its source: a `FaceInfo`, the core's `FontInfo` over every file the
face is made of. `Fonts.info` and `InspectStore.info` are its
reactive faces.

| Source       | Where the bytes come from                          |
| ------------ | -------------------------------------------------- |
| Curated      | The font cache; the family was stored when opened  |
| Google Fonts | The same; one file per script, merged              |
| System       | The Local Font Access API; the face's own file     |
| My fonts     | Read once, when the file or URL was added          |

- **A face, not a family**: the upright and the italic, and each
  weight of a static family, are files of their own with features
  and metrics of their own. `faceStyle` picks the face a layer
  draws with; a drag along a variation axis stays on one.
- **Merged**: features and coverage are the union over the face's
  files, the glyph count their sum; names and metrics are the first
  file's.
- **Nothing is downloaded for a panel**: the files at hand are read.
  A Google family keeps the scripts no text has needed in files that
  were never fetched; they are counted in `unread`, and fetched (and
  stored) only for the character view, which shows them.
- **When**: once the page is idle, for the layers' fonts, so the
  section headers can say what is inside. Never per frame: a face is
  read once and remembered, 24 faces at most.
- **Collections**: a system `.ttc` is read face by face, once for all
  of its families.

## Library

One rule for the layout: the toolbar finds, the sidebar says how
fonts are drawn and narrows the list, the detail pane is about the
selected font.

- **Toolbar**: the search (`/` or `Ctrl+F`) and the order (name,
  popularity, rating); under them how many fonts are left and what
  narrows them, with `Clear` (`Shift+Backspace`).
- **Sidebar**: `Preview` first: preview text, size, weight (`-` and
  `=`) and upright or italic (`I`). An empty preview text shows each
  family's name. Then sources with their state, `Rating` (`5 stars`,
  `4 and up`, `3 and up`, `2 and down`, `Unrated`), named lists, and
  what the fonts are: `Class`,
  `Styles` (variable or static, italics, monospace, the lightest and
  boldest weight, how many weights), `Axes` and `Scripts`. `Storage` is last.
  Lists are made, renamed and deleted there.
- **Filters combine**: a source, a rating, a list and the rest all
  apply at once. Click a source, rating or list again to drop it.
  Classes add up (garalde or didone); axes and scripts all have to be
  there. A variable family has every weight of its `wght` range and
  counts its hundreds as weights.
- **Counts**: each choice shows how many fonts it would show, the
  other filters as they are; one pass over the catalog per change.
- **Class**: the classes of fontex-db under `Serif`, `Sans` and
  `Other`. A family without one is under what its source calls it,
  `Other serif`, `Other sans` or `Display`, and else, like every
  symbol font, under `Unclassified`: each family has one place, and
  none is out of reach. Those four are no classes: the detail pane
  tags such a font with its category.
- **Monospace**: what fontex-db measured, where it knows the family,
  else its category. It combines with every class.
- **Unknown data**: only Google Fonts lists scripts, an unreadable
  system font has no axes, an own font file lists no styles. Such a
  family drops out while that filter is set, never in by guess; the
  section header says how many it left out.
- **Preview style**: rows and the specimen draw the weight and
  italic chosen. A family without them draws its nearest real style,
  never a faked one, and names it on its caption, e.g. `≈ Semibold`.
  While the weight or the text changes, rows show what they have;
  once it holds still for a moment, each fetches its new style.
- **List**: virtualized. The selected row is kept in view. A row
  shows its layer slots, stars and a list button; a note shows as an
  icon.
  A double click or `Enter` opens the family in Font, on the
  selected layer; the first layer when there is none.
- **Layer slots**: a row and the detail pane show the badge of
  every layer that holds the family, a family on several layers
  included. On the selected or hovered row, outlines stand for the
  other layers and the next free letter: two layers offer `Z` `X`
  `C`, four offer all four. A press on an outline puts the family
  there, in place of that layer's font, its place kept, or on a new
  layer; a press on a badge takes that layer away. `Z` `X` `C` `V`
  press the selected family's slots; a key past the next free letter
  does nothing. One helper, `InspectStore.pressSlot`, does both.
  The Library stays on screen.
- **Rating**: click a star to give that many, click the last lit one
  to take the rating back; `1` to `5` and `0` do the same for the
  selected family. One or two stars dim the row. When a rating takes
  the selected family out of the list, as in `Unrated`, the selection
  moves to the row that took its place.
- **Detail pane**: the rating, class, layer slots, specimen, family
  tree, similar families, description, facts, your own note, list
  membership, and `Open in Font`, like `Enter`. It is the
  Library's inspector; see [Shell](#shell).

## Font, Compare and Characters

One store, `InspectStore` in `src/inspect/`, holds the layers; the
mode on screen says what its getters show. The three modes share one
view, so a switch keeps every element: no font loads again, nothing
flashes.

- **Layers**: the top of the panel, held in place while the sections
  under it scroll. A row is a font: its letter and colour, its name,
  its key, an eye and a bin. A click selects a layer, and a click on
  its name picks its font; `+` adds a layer through the same picker,
  the folder and cloud buttons from a file or a URL. Drag a row to
  reorder, or `,` and `.`; `Z`, `X`, `C` and `V` select layers A to
  D. Under the rows, the selected layer's family and its axes. Four
  layers at most: past that a knob drag over an aligned
  2.6k-character sample drops frames, and `+` says so. The layers and
  the selection come back after a reload; a layer whose family can't
  be had goes to the default.
- **Order**: the top layer is first in a split, left or above, and
  on top in an overlay. A letter and its colour belong to a place,
  not a layer: the top one is always A, orange, then B, C and D, so
  a reorder or a removal letters the layers again. A hidden layer
  keeps its place and letter.
- **Font** shows the selected layer, hidden or not. Its panel:
  `Layers`, `Sample`, `Style`, `Features` and `About`.
- **Compare** shows every visible layer: `Layers`, `Compare`,
  `Align`, `Sample`, `Style`, `Features`, `About`.
- **Characters** shows their characters: `Layers`, `Compare`,
  `Align` (size matching only), `Style`, `Features`.
- **Eye**: `V` or the eye hides a layer from Compare and Characters.

- **Rendering**: the sample is plain DOM text in the real font. No
  canvas, transforms or forced smoothing, and none of the UI's own
  type settings. Knobs write `font-variation-settings`, `font-weight`,
  `font-style`, `font-size` and `font-optical-sizing`, at most once
  per frame, and never recreate an element. The legend above the
  text is written in that frame too. Each layer's text stands in a
  fixed place in the page: a selection, a reorder, a hidden or a
  shown layer moves it with CSS, never builds it again.
- **Knobs follow the selection**: `Style`, `Features` and `About` show
  the selected layer's values, one row per knob. A knob's link button
  makes one value drive every layer; linking takes the selected
  layer's value. Unlinked, the row writes the selected layer alone
  and wears its badge. Optical size starts unlinked, the rest linked.
- **Font picker**: type to search the whole catalog; arrows, Enter
  and Escape work. Recent families come first, then those with three
  stars or more, best first; one- and two-star families come last.
  The font loads, then lands on its layer. A new layer's font that
  can't be had takes the layer away again.
- **Default**: a fresh start shows the curated Inter on two layers,
  optical size auto against its default. The first time it comes
  over the network, then from the font cache.
- **No font yet**: a layer's text is drawn in its own font or not at
  all; see [Real fonts only](#real-fonts-only). A family on its way
  holds the text's place and its label says `Loading …`; with no font
  to show, no layer, or every layer hidden, the stage says why.
- **Static families**: the weight knob snaps to the weights the
  family has, italic is a switch. Nothing is synthesized; a missing
  style is named under the knob.
- **Split**: `Columns` puts a column per layer, `Rows` a row; `C`
  flips between them. A stage under 720px wide shows rows either
  way. Every column but the last is a whole number of pixels wide,
  so each starts on a pixel and every layer rasterizes alike.
- **Overlay**: `Tint` draws each layer in its colour, the ones above
  the bottom blended over it. `Difference` compares pairs: the top
  two visible layers. Blending may cost subpixel antialiasing; one
  visible layer is drawn unblended.
- **Align**: in Compare, the texts of the layers can be laid out
  together. `Lines`: a line holds the same words in every layer, each
  font spacing them its own way. `Words`: a word starts at the same
  place in every layer. `Letters`: a character sits in the same slot
  in every layer, centred, with no kerning or ligatures across slots.
  In all three the lines and baselines coincide: every line is set in
  every layer's font, all but one unseen. `Natural`, the default,
  leaves each to wrap alone.
- **How it aligns**: the browser shapes and draws all of it. Every
  distinct word or character sits once per layer in a hidden probe,
  measured once per frame before the frame's styles are written. The
  shared line breaks and the room a narrower twin needs follow from
  that, so the sample is laid out once per frame. `Lines` keeps a
  paragraph one run of text and takes any sample. `Words` and
  `Letters` need an element per unit and layer, and stop at 240 words
  and 300 characters, where a knob drag over four layers still holds
  the display rate; the stage says how much it left out.
- **Size matching**: `x-height` or `Cap height` sets every layer at
  the font size where that height equals the first visible layer's,
  by the fonts' own metrics. A reorder changes the reference. The
  legend shows the size each is set in.
- **Own fonts**: load a file (button or drop) or a URL: TTF, OTF,
  WOFF, WOFF2, or a collection's first face. It comes as a new layer,
  or on the selected one when there are four. Axes come from the
  font's `fvar` table, so every axis gets a knob.
- **Panel**: on the right, the mode's inspector; see [Shell](#shell).
  Drag the line beside it to resize (arrow keys work too). Sections
  collapse; `Features` and `About` start collapsed, with a summary in
  the header. A control never changes what is above it.
- **Features**: the selected layer's OpenType features, grouped:
  ligatures, figures, case, stylistic sets, character variants,
  alternates, other. A switch shows whether a feature is applied; it
  takes the accent once it is off the font's default, and only those
  are written, as `font-feature-settings`. Each layer owns its
  choices; the copy button gives every other layer the selected
  one's, those its font has. Features the text engine drives are
  listed, not switched. A choice stays with the layer through a
  change of font.
- **About**: the selected layer's names, licence, format, line
  metrics of `hhea`, `typo` and `win`, heights, widths, classes,
  counts and axes, in font units. A named instance moves the axis
  knobs to it.
- **Characters**: every character the visible layers cover in place
  of the text, by Unicode block, in each layer's settings. Hairlines
  grid the cells, and each block's name heads its grid. A cell draws
  the character once per layer above its code point: in layer order,
  side by side or stacked in a split, a dashed line between; on top
  of each other in an overlay. A character one font lacks is a dashed
  box, never a fallback glyph; one only one font has takes its colour
  on the code point. The status line names the character under the
  pointer; a click copies it. Rows are virtualized.
- **Coverage**: with different fonts on screen, `All`, `In all` and
  `Not in all` pick the characters by whether every layer has them,
  each with its count; `Shift+G` goes to the next. The choice is
  saved.

## Keyboard

Every command is one entry of `COMMANDS` in `src/keys/commands.ts`:
an id, a title, its keys, where it applies, when it is enabled and
what it does. One listener (`src/keys/Shortcuts.svelte`) runs them;
the cheat sheet (`?`), the command palette (`Ctrl+K`), the tooltips
and the [shortcut tables](../README.md#shortcuts) come from this list.

- **Physical keys**: a binding names the key a US keyboard labels so,
  and works under any layout: `X` is the key that types `ч` on a
  Ukrainian one.
- **Typing**: single keys wait while a field has the focus. `Esc`
  leaves a field; so does `Enter`, except in a text area. Combos with
  `Ctrl` work in fields too.
- **Widgets first**: a control that uses a key itself keeps it: a
  slider its arrows, a popover its `Esc`. While a dialog or popover
  has the focus, only `?` and `Ctrl+K` get through.
- **Held keys** repeat the nudges and the selection moves, nothing
  else.
- **Platform**: `Ctrl` in the tables is `⌘` on macOS.
- **Browser combos** are left alone: `Ctrl+1..9`, `Ctrl+W`, `Ctrl+T`,
  `Ctrl+N`, `Ctrl+L`, `Ctrl+R` and their kin. A test keeps the keymap
  off them, and off two commands sharing a key.
- **Layers**: a nudge moves the selected layer's value; every
  layer's, as one value, while the knob is linked.

The tables are generated: `npm run sync:keys` rewrites them from the
keymap, and `npm test` fails when they are out of step.

## Shell

- The mode is the route, `#/library`, `#/font`, `#/compare` or
  `#/characters`, and comes back after a reload. So do the theme and
  whether the inspector shows. An unknown route, such as an old
  `#/versus`, opens the last mode.
- **Inspector**: the pane on the right of a mode, holding the
  settings of what it has open: the layers and their panel in Font,
  Compare and Characters, the detail pane in the Library. One button in
  the top bar and one key, `Shift+I`, hide and show it in every mode;
  hiding it gives the content more room. Commands that need a control
  inside the inspector show it again.
- Made for a desktop window, 800px wide or more.
- Saved view state is versioned per store (`src/persist.ts`). A shape
  change bumps the version; the old state is dropped, not migrated.
  User data is the exception: see [Fonts](#fonts).

## Desktop app

`desktop/` is an Electron window around the same UI. Nothing in
`src/` knows of it: what the page needs, it gets from the browser
engine, as on the web.

```sh
npm run desktop          # build the UI and the main process, and start
npm run smoke:desktop    # check that it works, from the outside
npm run package:desktop  # installers for this system, in desktop/release/
npm run measure:memory   # memory through a long session (Linux)
npm run sync:icons       # redraw the icons from icon.svg (needs uv)
```

| Part               | What                                             |
| ------------------ | ------------------------------------------------ |
| `main.ts`          | Start, single instance, quit                     |
| `scheme.ts`        | `app://fontex/`: serves the built UI, with a CSP |
| `guard.ts`         | Permissions, navigation, links to the web        |
| `window.ts`        | The one window; `placement.ts` remembers where   |
| `menu.ts`          | The menu bar of macOS                            |
| `builder.yml`      | Packages, fuses, metadata (electron-builder)     |
| `release-notes.md` | What every release says; see `AGENTS.md`         |

- **Built apart**: `vite build --mode desktop` leaves the UI in
  files. The page then loads the UI fonts and the font core when it
  needs them, and Chromium keeps its scripts compiled.
- **Installed fonts** are listed from the first start, with no
  prompt: the main process grants `local-fonts`, and copying to the
  clipboard, to its own page, and nothing else to anyone.
- **User data** is where it is on the web: `localStorage` and
  IndexedDB, under the origin `app://fontex`, in the system's folder
  for app data (`~/.config/Fontex` on Linux). An update keeps it. The
  app from the sources has a folder of its own, `Fontex-dev`.
- **Locked down**: the page runs sandboxed, with no preload and no
  way to reach the main process. It can't leave its address; a link
  opens in the system's browser.
- **The frame follows the theme** by way of the page's
  `<meta name="theme-color">`, so the window opens in the colour it
  was closed in, never white.
- **On Linux from the sources**, Chromium's sandbox may need its
  helper set up once; Electron says how when it refuses to start.

## Known gaps

- **The font picker while fonts load**: a row's name is its sample,
  so until its font comes in a row is a band, unnamed.
- **A variable face past the first of a collection** can't be
  registered from its file: Chromium takes only the first. It renders
  as installed, at its named instances, without axis knobs.
- **A word wider than a line** wraps by itself in each layer while
  the text is aligned: its lines don't pair up. Its paragraph stands
  as tall as the same one of the first other layer on the stage, so
  with three layers or more a third may still differ. `Letters`
  breaks such a word at the same places.
- **Size matching reads the font's static metrics** (`OS/2`): an axis
  that moves the x-height, such as optical size, isn't followed.
- **Characters have no names**: the Unicode name table weighs more
  than the font core. A character is identified by code point, block
  and general category.
- **Without font storage** (a private window), describing a web font
  fetches its files again, from the HTTP cache.
- **A stored family is never refreshed**: a new version upstream
  shows up after `Clear other` or `Clear all`.
- **After a clear**, a family that was on screen stays loaded, and is
  stored again only when it next loads from the network. Kept
  families download again when they are opened, not by themselves.
- **A first run offline** has nothing to show on the layers: the
  default font isn't stored yet. A system font, a file or a reload
  once the network is back gets past it.
- **The browser owns the disk**: under storage pressure it may drop
  the cache, kept fonts included.
- **An installed static font** swapped under the same names keeps its
  remembered record until `Clear all`.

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
| `SortableList`                     | A short list the pointer reorders |
| `Popover`, `tooltip`, `Tooltip`    | Floating boxes and hints          |
| `PanelLayout`, `PanelSection`      | Resizable side panel, its blocks  |
| `Stars`                            | A rating: shown, and set          |
| `Switch`                           | On or off, against a default      |
| `Dialog`                           | A modal box over the app          |
| `anchors.ts`                       | Reach a control by name           |
| `Empty`, `Progress`, `Tag`, `Kbd`  | Empty states, progress, labels    |
| `SystemAccess`                     | The system fonts permission step  |

The UI is set in Geist and Geist Mono. Both themes are defined in
`tokens.css`; the switch is in the top bar.

The wordmark, `fontex` in Jost Medium, is drawn from outlines, not
set in a loaded font: `npm run sync:wordmark` shapes the word with
HarfBuzz, kerning included, from a pinned Jost and writes the path to
`src/shell/wordmark.json`. It takes the text colour.

## Layout

| Path               | What                                      |
| ------------------ | ----------------------------------------- |
| `src/shell/`       | Top bar, modes and routes, drop zone      |
| `src/keys/`        | Keymap, key listener, cheat sheet         |
| `src/ui/`          | Design tokens and shared components       |
| `src/catalog/`     | Sources, search, user data, caches. No UI |
| `src/fonts/`       | `Fonts`, the reactive catalog             |
| `core/`            | Font core: the Rust crate and its tests   |
| `src/core/`        | Font core: `readFont` and its types       |
| `src/library/`     | Library mode: store, sidebar, list, pane  |
| `src/inspect/`     | Font, Compare, Characters: the layers'    |
|                    | store, layers pane, panel, knobs, stage,  |
|                    | character grid, alignment (`align.ts`,    |
|                    | `fit.ts`)                                 |
| `desktop/`         | The desktop app's window, menu, packaging |
| `src/persist.ts`   | Versioned state in `localStorage`         |
| `scripts/`         | Snapshot writers, wordmark, font core     |
| `tests/`           | Catalog, cache, stores, keymap, reader    |
