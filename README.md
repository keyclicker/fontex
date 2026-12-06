# Fontex

Variable font explorer. Four modes, switched from the top bar:

- **Library**: the font catalog. Browse, rate, list and annotate
  2,000+ families, each drawn in its own font.
- **Specimen**: one font up close. Text, weight, size and optical
  size knobs, OpenType features to switch, the font's names and
  metrics.
- **Versus**: font A against font B in running text, split or
  overlaid, aligned and matched in size.
- **Glyphs**: every character A and B cover, side by side or
  overlaid, filtered by who has them.

Specimen, Versus and Glyphs are three views of one state: the same
fonts A and B, axis values, features, sample text and size. A switch
between them changes the view, never what is selected.

```sh
npm install
npm run dev             # dev server
npm run check           # svelte-check: types of .svelte and .ts
npm run build           # check, then write dist/index.html
npm test                # catalog, stores, keymap and font reader tests
npm run build:core      # the font core: Rust to WebAssembly
npm run test:core       # the font core's own tests (cargo test)
npm run sync:google     # refresh the Google Fonts snapshot
npm run sync:keys       # rewrite the shortcut tables in this file
npm run sync:unicode    # refresh the Unicode block list
npm run sync:wordmark   # redraw the wordmark from Jost (needs uv)
npm run sync:marks      # rewrite the missing and pending marks (uv)
npm run check:registry  # fetch every registry font, check its axes
```

Svelte 5, TypeScript, Vite; the font reader is Rust, compiled to
WebAssembly. `dist/index.html` is the whole app: scripts, styles, the
UI's own fonts, the font core and the Google Fonts listing are
inlined. No font to explore is: every one comes from the catalog,
fetched when a family is shown and stored once it is opened; see
[Caching](#caching).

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
- **System fonts** need Chromium, HTTPS or localhost, and a click on
  `Grant access`. The first listing reads every font file: seconds,
  with a progress bar. Later ones don't.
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

## Real fonts only

Text set in a family's font is drawn in that font or not at all: no
system or default font stands in, for the text or for a character.
Rows, pins, the specimen, the font picker and the stage share one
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

Three things are held on to, each with its own bound. `src/catalog/`
has them: `memory.ts`, `cache.ts`, `system.ts`, and the one policy
they share in `eviction.ts`.

| What         | Where                     | Bound                       |
| ------------ | ------------------------- | --------------------------- |
| Loaded fonts | The page, as `FontFace`s  | 8 MB, and 400 preview faces |
| Font files   | IndexedDB, `fontex-fonts` | 100 MB, kept fonts aside    |
| System fonts | `localStorage`            | One record per family       |

- **In use is never released.** A view claims the families it shows:
  A and B in every mode, every row and the detail pane in the Library.
  Pinned families are claimed while pinned, in either mode.
  Past the bound the rest goes, least recently used first, a moment
  after the font that tipped it came in.
- **Stored**: a family put on A or B, given three stars or more,
  or put on a list. The Latin files come with it; a file for another
  script is added once a sample needs it. A row scrolled past stores
  nothing.
- **Kept**: families with three stars or more, or on a list, are
  never evicted and don't count toward the 100 MB. The others go
  beyond it, least recently used first; the fonts on A and B stay.
- **Offline**: a stored family loads from the cache alone, no request
  made. Library rows of stored families draw with those files.
- **System fonts**: what reading a family's files taught is
  remembered by the names of its faces, so only a family that gained,
  lost or renamed a face is read again. A variable family's files are
  read when it loads, which also notices one swapped under the same
  names.
- **Storage**, at the foot of the Library sidebar, shows what is
  stored and clears it: `Clear other` drops what isn't kept,
  `Clear all` the kept files and the system listing too. Ratings,
  notes and lists stay either way.
- **Behind interfaces**: `FontCacheStorage` and `DocumentStorage`, so
  the desktop app can keep both on disk. No service worker: the app
  runs from one file.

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
  and metrics of their own. `faceStyle` picks the face a variant
  draws with; a drag along a variation axis stays on one.
- **Merged**: features and coverage are the union over the face's
  files, the glyph count their sum; names and metrics are the first
  file's.
- **Nothing is downloaded for a panel**: the files at hand are read.
  A Google family keeps the scripts no text has needed in files that
  were never fetched; they are counted in `unread`, and fetched (and
  stored) only for the character view, which shows them.
- **When**: once the page is idle, for the fonts on A and B, so the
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
  what the fonts are: `Category`,
  `Styles` (variable or static, italics, the lightest and boldest
  weight, how many weights), `Axes` and `Scripts`. `Storage` is last.
  Lists are made, renamed and deleted there.
- **Filters combine**: a source, a rating, a list and the rest all
  apply at once. Click a source, rating or list again to drop it.
  Categories add up (serif or sans); axes and scripts all have to be
  there. A variable family has every weight of its `wght` range and
  counts its hundreds as weights.
- **Counts**: each choice shows how many fonts it would show, the
  other filters as they are; one pass over the catalog per change.
- **Unknown data**: only Google Fonts lists scripts, system and own
  fonts have no category, an unreadable system font has no axes, an
  own font file lists no styles. Such a family drops out while that
  filter is set, never in by guess; the section header says how many
  it left out.
- **Preview style**: rows, pins and the specimen draw the weight and
  italic chosen. A family without them draws its nearest real style,
  never a faked one, and names it on its caption, e.g. `≈ Semibold`.
  While the weight or the text changes, rows show what they have;
  once it holds still for a moment, each fetches its new style.
- **List**: virtualized. The selected row is kept in view. A row
  shows its stars, a list and a pin button; a note shows as an icon.
  A double click or `Enter` opens the family as variant A, in
  Specimen.
- **Pinned**: `P` or the pin button puts a family in a strip above
  the list; its row stays where it was, marked. The strip ignores the
  search and the filters, draws like the rows, and scrolls past 40%
  of the height. Its entries select and open like rows. Pins come
  back after a reload until unpinned or cleared (`Shift+P`). They are
  not a list.
- **Rating**: click a star to give that many, click the last lit one
  to take the rating back; `1` to `5` and `0` do the same for the
  selected family. One or two stars dim the row. When a rating takes
  the selected family out of the list, as in `Unrated`, the selection
  moves to the row that took its place.
- **Detail pane**: the rating, pin, specimen, facts, the note, list
  membership, and `Compare as A` / `Compare as B`, like `A` and `B`:
  the family goes onto that side, in Versus. It is the Library's
  inspector; see [Shell](#shell).

## Specimen, Versus and Glyphs

One store, `InspectStore` in `src/inspect/`, holds A and B; the mode
on screen says what its getters show. The three modes share one view,
so a switch keeps every element: no font loads again, nothing
flashes.

- **Specimen** shows one variant, A unless `X` (or a click on B's
  label above the text) picks B; `Z` goes back. Its panel: `Font`,
  `Sample`, `Style`, `Features` and `About`, for that variant alone.
- **Versus** shows A and B: `Font`, `Compare`, `Align`, `Sample`,
  `Style`, a `Features` section each, `About`.
- **Glyphs** shows their characters: `Font`, `Compare`, `Align` (size
  matching only), `Style`, a `Features` section each.

- **Rendering**: the sample is plain DOM text in the real font. No
  canvas, transforms or forced smoothing, and none of the UI's own
  type settings. Knobs write `font-variation-settings`, `font-weight`,
  `font-style`, `font-size` and `font-optical-sizing`, at most once
  per frame, and never recreate an element. The legend above the
  text is written in that frame too.
- **A/B**: each knob holds a value per variant. The link button on a
  knob shares one value; unlinked, the knob splits into two lanes.
  Specimen shows its variant's lane alone, without the button; a
  linked value still holds for both.
- **Font picker**: type to search the whole catalog; arrows, Enter
  and Escape work. Recent families come first, then those with three
  stars or more, best first; one- and two-star families come last.
  The font loads, then lands on A, B or both, as the knob is
  linked. A and B come back after a reload; one whose family can't
  be had goes to the default.
- **Default**: a fresh start shows the curated Inter. The first
  time it comes over the network, then from the font cache.
- **No font yet**: a variant's text is drawn in its own font or not
  at all; see [Real fonts only](#real-fonts-only). A family on its
  way holds the text's place and its label says `Loading …`; with no
  font to show, the stage says why.
- **Static families**: the weight knob snaps to the weights the
  family has, italic is a switch. Nothing is synthesized; a missing
  style is named under the knob.
- **Split**: `Columns` puts A left of B, `Rows` puts A above B; `C`
  flips between them. A stage under 720px wide shows rows either
  way. Column A is a whole number of pixels wide, so both sides
  rasterize alike.
- **Overlay**: `Tint` and `Difference` blend the two layers, which may
  cost subpixel antialiasing.
- **Alone**: in either overlay of Versus or Glyphs, `Z` shows A alone
  and `X` B alone, untouched: native text, no blending. The key of the
  one showing brings the overlay back; so do the A and B labels above
  the text. Side by side in a split there is nothing to flip in place,
  so the keys do nothing there. For a quick look, like Specimen's
  variant: neither is saved.
- **Align**: in Versus, the text of A and B can be laid out
  together. `Lines`: a line holds the same words in both, each font
  spacing them its own way. `Words`: a word starts at the same place
  in both. `Letters`: a character sits in the same slot in both,
  centred, with no kerning or ligatures across slots. In all three
  the lines and baselines of A and B coincide: every line is set in
  both fonts, one of them unseen. `Natural`, the default, leaves
  each to wrap alone.
- **How it aligns**: the browser shapes and draws all of it. Every
  distinct word or character sits once per variant in a hidden probe,
  measured once per frame before the frame's styles are written. The
  shared line breaks and the room a narrower twin needs follow from
  that, so the sample is laid out once per frame. `Lines` keeps a
  paragraph one run of text and takes any sample. `Words` and
  `Letters` need an element per unit and stop at 240 words and 300
  characters, where a knob drag still holds the display rate; the
  stage says how much it left out.
- **Size matching**: `x-height` or `Cap height` sets B at the font
  size where that height equals A's, by the fonts' own metrics. The
  legend shows the size B is set in.
- **Own fonts**: load a file (button or drop) or a URL: TTF, OTF,
  WOFF, WOFF2, or a collection's first face. Axes come from the
  font's `fvar` table, so every axis gets a knob.
- **Panel**: on the right, the mode's inspector; see [Shell](#shell).
  Drag the line beside it to resize (arrow keys work too). Sections
  collapse; `Features` and `About` start collapsed, with a summary in
  the header. `Font` leads in every mode. A control never changes
  what is above it.
- **Features**: the font's OpenType features, grouped: ligatures,
  figures, case, stylistic sets, character variants, alternates,
  other. A switch shows whether a feature is applied; it takes the
  accent once it is off the font's default, and only those are
  written, as `font-feature-settings`. Each variant owns its choices:
  while A and B both show, each has a `Features` section of its own,
  headed by its badge, with its font's features alone. The copy
  button there takes the other variant's choices, those this font
  has. Features the text engine drives are listed, not switched. A
  choice stays with the variant through a change of font.
- **About**: names, licence, format, line metrics of `hhea`, `typo`
  and `win`, heights, widths, classes, counts and axes, in font
  units. Two different fonts stand side by side. A named instance
  moves the axis knobs to it.
- **Characters**: Glyphs shows every character the fonts cover in
  place of the text, by Unicode block, in the variants' settings.
  Hairlines grid the cells, and each block's name heads its grid.
  A cell draws the character once per variant above its code point:
  A then B, side by side or stacked in a split, a dashed line
  between; on top of each other in an overlay. A character one font
  lacks is a dashed box, never a fallback glyph, and its code point
  takes the colour of the font that has it. The status line names
  the character under the pointer; a click copies it. Rows are
  virtualized.
- **Coverage**: with two different fonts on screen, `All`, `Both`,
  `Only A` and `Only B` pick the characters by who has them, each
  with its count; `Shift+G` goes to the next. The choice is saved.

## Keyboard

Every command is one entry of `COMMANDS` in `src/keys/commands.ts`:
an id, a title, its keys, where it applies, when it is enabled and
what it does. One listener (`src/keys/Shortcuts.svelte`) runs them;
the cheat sheet (`?`), the command palette (`Ctrl+K`), the tooltips
and the tables below are drawn from the same list.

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
- **Platform**: `Ctrl` below is `⌘` on macOS.
- **Browser combos** are left alone: `Ctrl+1..9`, `Ctrl+W`, `Ctrl+T`,
  `Ctrl+N`, `Ctrl+L`, `Ctrl+R` and their kin. A test keeps the keymap
  off them, and off two commands sharing a key.
- **A and B**: a nudge moves a linked knob as one value. Unlinked, it
  moves each variant on screen by the same step.

The tables are generated: `npm run sync:keys` rewrites them from the
keymap, and `npm test` fails when they are out of step.

<!-- shortcuts:start -->

**Everywhere**

| Keys | What |
| --- | --- |
| `Q` | Open Library |
| `W` | Open Specimen |
| `E` | Open Versus |
| `R` | Open Glyphs |
| `Shift+I` | Show or hide the inspector |
| `Shift+T` | Switch between the light and dark theme |
| `Ctrl+K` | Find a command |
| `?` | Show the keyboard shortcuts |

**Library**

| Keys | What |
| --- | --- |
| `/` or `Ctrl+F` | Search the fonts |
| `↓` | Select the next font |
| `↑` | Select the previous font |
| `PgDn` | Select a screen further down |
| `PgUp` | Select a screen further up |
| `Home` | Select the first font |
| `End` | Select the last font |
| `1` | Give the font 1 star |
| `2` | Give the font 2 stars |
| `3` | Give the font 3 stars |
| `4` | Give the font 4 stars |
| `5` | Give the font 5 stars |
| `0` | Clear the font's rating |
| `N` | Edit the note |
| `L` | Add the font to a list |
| `Enter` | Open the font in Specimen |
| `A` | Compare the font as A, in Versus |
| `B` | Compare the font as B, in Versus |
| `P` | Pin the font, or unpin it |
| `Shift+P` | Unpin every font |
| `V` | Variable fonts only, on or off |
| `Shift+Backspace` | Clear the search and every filter |
| `[` | Preview smaller |
| `]` | Preview larger |
| `Shift+[` | Preview smaller by 10 |
| `Shift+]` | Preview larger by 10 |
| `-` | Preview lighter |
| `=` | Preview bolder |
| `I` | Preview in italic, on or off |

**Specimen, Versus and Glyphs**

| Keys | What |
| --- | --- |
| `A` | Pick the font of A |
| `B` | Pick the font of B |
| `Shift+F` | Find a feature |
| `[` | Size down |
| `]` | Size up |
| `Shift+[` | Size down by 10 |
| `Shift+]` | Size up by 10 |
| `-` | Weight down |
| `=` | Weight up |
| `Shift+-` | Weight down by 100 |
| `Shift+=` | Weight up by 100 |

**Specimen**

| Keys | What |
| --- | --- |
| `Z` | Show A |
| `X` | Show B |

**Specimen and Versus**

| Keys | What |
| --- | --- |
| `Shift+E` | Edit the sample text |
| `I` | About the font, open or closed |

**Versus and Glyphs**

| Keys | What |
| --- | --- |
| `S` | Split A and B |
| `C` | Split into columns or rows |
| `O` | Overlay A and B |
| `T` | Overlay as tint |
| `D` | Overlay as difference |
| `Z` | A alone, or the overlay again |
| `X` | B alone, or the overlay again |
| `Shift+X` | Swap A and B |
| `M` | Match B's size to A: off, x-height, cap height |

**Versus**

| Keys | What |
| --- | --- |
| `1` | Align naturally, each on its own |
| `2` | Align by lines |
| `3` | Align by words |
| `4` | Align by letters |

**Glyphs**

| Keys | What |
| --- | --- |
| `Shift+G` | Filter the characters: all, both, only A, only B |

<!-- shortcuts:end -->

## Shell

- The mode is the route, `#/library`, `#/specimen`, `#/versus` or
  `#/glyphs`, and comes back after a reload. So do the theme and
  whether the inspector shows. An unknown route, such as an old
  `#/inspect`, opens the last mode.
- **Inspector**: the pane on the right of a mode, holding the
  settings of what it has open: the panel of A and B in Specimen,
  Versus and Glyphs, the detail pane in the Library. One button in
  the top bar and one key, `Shift+I`, hide and show it in every mode;
  hidden, its room goes to the content. A command that needs a control inside it shows it.
- Made for a desktop window, 800px wide or more.
- Saved view state is versioned per store (`src/persist.ts`). A shape
  change bumps the version; the old state is dropped, not migrated.
  User data is the exception: see [Fonts](#fonts).

## Known gaps

- **The font picker while fonts load**: a row's name is its sample,
  so until its font comes in a row is a band, unnamed.
- **A variable face past the first of a collection** can't be
  registered from its file: Chromium takes only the first. It renders
  as installed, at its named instances, without axis knobs.
- **A word wider than a line** wraps by itself in A and in B while
  the text is aligned: its paragraph stays as tall in both, its lines
  don't pair up. `Letters` breaks such a word at the same places.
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
- **A first run offline** has nothing to show on A and B: the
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
| `src/inspect/`     | Specimen, Versus, Glyphs: the A/B store,  |
|                    | panel, knobs, stage, character grid,      |
|                    | alignment (`align.ts`, `fit.ts`)          |
| `src/persist.ts`   | Versioned state in `localStorage`         |
| `scripts/`         | Snapshot writers, wordmark, font core     |
| `tests/`           | Catalog, cache, stores, keymap, reader    |

## License

[AGPL-3.0-only](LICENSE). The UI's fonts (Geist, Geist Mono) are
under the SIL Open Font License 1.1, as is Jost (Owen Earl), whose
outlines draw the wordmark.
Icons are [Lucide](https://lucide.dev), ISC.

<!-- SPDX-License-Identifier: AGPL-3.0-only -->
