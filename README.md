# Fontex

Variable font tester: text, weight, size and optical size knobs, with
A/B compare side by side or overlaid.

```sh
npm install
npm run dev      # dev server
npm run build    # type-check, then write dist/index.html
npm test         # font axis reader tests
```

`dist/index.html` is the whole app: scripts, styles and the bundled
fonts (Inter, Literata, Source Serif 4) are inlined.

## How it works

- **Rendering**: the sample is plain DOM text in the real font. No
  canvas, transforms or forced smoothing. Knobs write
  `font-variation-settings`, `font-size` and `font-optical-sizing`,
  at most once per frame.
- **A/B**: each knob holds a value per variant. `A = B` links them;
  `A ≠ B` splits the knob into two lanes.
- **Overlay**: `Tint` and `Difference` blend the two layers, which may
  cost subpixel antialiasing. `Flip` shows one at a time, untouched.
- **Fonts**: load a file (button or drop) or a URL. Axes come from the
  font's `fvar` table, so every axis gets a knob. URL fonts are
  fetched again on reload; file fonts last for the session.
- **WOFF2** needs a browser whose `DecompressionStream` knows Brotli.
  TTF, OTF and WOFF work everywhere.

## Layout

| Path              | What                                    |
| ----------------- | --------------------------------------- |
| `src/fonts/`      | `fvar` reader, font library             |
| `src/state.ts`    | State model, store, persistence         |
| `src/ui/`         | Panel, knobs, stage, drop target        |
| `tests/`          | Reader tests, bundled-axes check        |

## License

[AGPL-3.0-only](LICENSE). Bundled fonts (Inter, Literata, Source
Serif 4) are under the SIL Open Font License 1.1.

<!-- SPDX-License-Identifier: AGPL-3.0-only -->
