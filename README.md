# Fontex

Variable font explorer. Three modes, switched from the top bar:

- **Library**: the font catalog. A placeholder for now.
- **Compare**: text, weight, size and optical size knobs, with A/B
  compare split or overlaid.
- **Glyphs**: glyph outlines. Not built yet.

```sh
npm install
npm run dev      # dev server
npm run check    # svelte-check: types of .svelte and .ts
npm run build    # check, then write dist/index.html
npm test         # font axis reader and compare store tests
```

Svelte 5, TypeScript, Vite. `dist/index.html` is the whole app:
scripts, styles and the bundled fonts are inlined.

## How it works

- **Shell**: the mode is the route, `#/library` or `#/compare`, and
  comes back after a reload. So do the theme and the panel side.
- **Rendering**: the sample is plain DOM text in the real font. No
  canvas, transforms or forced smoothing, and none of the UI's own
  type settings. Knobs write `font-variation-settings`, `font-size`
  and `font-optical-sizing`, at most once per frame, and never
  recreate an element.
- **A/B**: each knob holds a value per variant. The link button on a
  knob shares one value; unlinked, the knob splits into two lanes.
- **Split**: `Columns` puts A left of B, `Rows` puts A above B. A
  stage under 720px wide shows rows either way. Column A is a whole
  number of pixels wide, so both sides rasterize alike.
- **Overlay**: `Tint` and `Difference` blend the two layers, which may
  cost subpixel antialiasing. `Flip` shows one at a time, untouched;
  `X` flips.
- **Fonts**: load a file (button or drop) or a URL. Axes come from the
  font's `fvar` table, so every axis gets a knob. URL fonts are
  fetched again on reload; file fonts last for the session.
- **Panel**: drag the line beside it to resize (arrow keys work too);
  the button in the top bar docks it left or right. Sections collapse.
- **Window**: made for a desktop window, 800px wide or more.
- **WOFF2** needs a browser whose `DecompressionStream` knows Brotli.
  TTF, OTF and WOFF work everywhere.

## UI kit

`src/ui/` is the design system: one component per job, used by every
mode.

| File                               | What                              |
| ---------------------------------- | --------------------------------- |
| `tokens.css`                       | Colours, type, spacing, sizes     |
| `icons.ts`, `Icon`                 | The icon set (Lucide), one size   |
| `Button`, `IconButton`             | Actions and toggles               |
| `Segmented`, `Tabs`                | Pick a value; switch a view       |
| `Slider`, `NumberField`            | A number, by drag or exact        |
| `TextField`, `TextArea`, `Select`  | Text and choices                  |
| `PanelLayout`, `PanelSection`      | Resizable side panel, its blocks  |
| `tooltip`, `Tooltip`, `Kbd`        | Hints and shortcut keys           |

The UI is set in Geist and Geist Mono. Both themes are defined in
`tokens.css`; the switch is in the top bar.

## Layout

| Path               | What                                      |
| ------------------ | ----------------------------------------- |
| `src/shell/`       | Top bar, modes and routes, drop zone      |
| `src/ui/`          | Design tokens and shared components       |
| `src/compare/`     | Compare mode: store, panel, knobs, stage  |
| `src/library/`     | Library mode                              |
| `src/fonts/`       | `fvar` reader, loaded fonts               |
| `src/persist.ts`   | Versioned state in `localStorage`         |
| `tests/`           | Reader, bundled-axes and store tests      |

## License

[AGPL-3.0-only](LICENSE). Bundled fonts (Geist, Geist Mono, Inter,
Literata, Source Serif 4) are under the SIL Open Font License 1.1.
Icons are [Lucide](https://lucide.dev), ISC.

<!-- SPDX-License-Identifier: AGPL-3.0-only -->
