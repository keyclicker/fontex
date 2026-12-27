<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)"
            srcset="docs/images/logo-dark.svg">
    <img src="docs/images/logo.svg" alt="fontex" width="224">
  </picture>
</p>

<p align="center">
  Compare variable fonts side by side or overlay them letter by letter.
</p>

<p align="center">
  <a href="#installation">
    <img src="docs/images/badge-version.svg" alt="v0.1.0"></a>
  <a href="#explore-the-library">
    <img src="docs/images/badge-fonts.svg" alt="2,000+ fonts"></a>
  <a href="#license">
    <img src="docs/images/badge-license.svg" alt="AGPL-3.0"></a>
</p>

<p align="center">
  <a href="#installation">Install</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#explore-the-library">Library</a> ·
  <a href="#shortcuts">Shortcuts</a>
</p>

fontex is a variable font explorer for macOS, Windows and Linux. Browse
nearly 2,000 font families and the fonts installed on your computer,
inspect OpenType features, and compare up to four fonts at once.

Load your own fonts and vary the weight or optical size to see how each
letter changes.

<picture>
  <source media="(prefers-color-scheme: dark)"
          srcset="docs/images/preview-dark.png">
  <img src="docs/images/preview.png" alt="Two weights of Inter overlaid">
</picture>

<p align="center">
  <em>Inter at 675 and 400. Colored edges show where the outlines differ.</em>
</p>

## Installation

Download the app from the [latest release][release]. It lists the fonts
installed on your computer from the start.

| System | File |
| --- | --- |
| macOS | `mac-arm64.dmg` for Apple silicon, `mac-x64.dmg` for Intel |
| Windows | `win-x64.exe`, or `win-arm64.exe` for ARM |
| Ubuntu, Debian | `linux-amd64.deb`, or `linux-arm64.deb` for ARM |
| Other Linux | `linux-x86_64.AppImage`, or `linux-arm64.AppImage` for ARM |

The app isn't signed yet, so the system warns you the first time:

- **macOS**: drag the app to Applications, open it, and click **Done**
  in the warning. Then go to **System Settings › Privacy & Security**,
  scroll down and click **Open Anyway**.
- **Windows**: in the SmartScreen window, click **More info**, then
  **Run anyway**.
- **AppImage**: allow it to run first, with `chmod +x`. On Ubuntu, take
  the deb: there Chromium's sandbox works only in the installed app.

[release]: https://github.com/keyclicker/fontex/releases/latest

### From the sources

You'll need Node.js, Rust with the `wasm32-unknown-unknown` target, and
the `wasm-bindgen` CLI version pinned in `core/Cargo.lock`. See the
[font core setup](docs/reference.md#font-core) for details.

```sh
git clone https://github.com/keyclicker/fontex.git
cd fontex
npm install
npm run dev
```

Open the local URL printed by Vite. To build a standalone page, run
`npm run build` and open `dist/index.html`. The page fetches catalog
fonts as you view them.

`npm run desktop` starts the desktop app instead. See
[Desktop app](docs/reference.md#desktop-app).

## Quick start

fontex opens with two layers of Inter. Watch the tail of the **g** as you
change the weight of one layer.

1. Open **Compare** and choose **Overlay**.
2. Under **Align**, choose **Letters** to keep each pair of letters together.
3. Unlink **Weight** and drag the slider for the top layer.

Switch to **Characters** to compare the rest of the alphabet. Your layers
and settings stay in place.

## Explore the library

Each family draws its own preview. Type a sample, filter by class or for
variable fonts, and save your favorites to a list. Press <kbd>Z</kbd> on
one family and <kbd>X</kbd> on another, then <kbd>E</kbd> to compare them.

For the most used families, the detail pane tells what a font is based
on, which fonts are similar, and what to use it for.

## Shortcuts

Press <kbd>?</kbd> for the shortcuts in the current view, or
<kbd>Ctrl</kbd> + <kbd>K</kbd> to find a command. On macOS, use
<kbd>⌘</kbd> in place of <kbd>Ctrl</kbd>.

<details>
<summary>All keyboard shortcuts</summary>

<!-- shortcuts:start -->

**Everywhere**

| Keys | What |
| --- | --- |
| `Q` | Open Library |
| `W` | Open Font |
| `E` | Open Compare |
| `R` | Open Characters |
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
| `Enter` | Open the font in Font, on the selected layer |
| `Z` | Put the font on layer Z, or take it off |
| `X` | Put the font on layer X, or take it off |
| `C` | Put the font on layer C, or take it off |
| `V` | Put the font on layer V, or take it off |
| `Shift+V` | Variable fonts only, on or off |
| `Shift+Delete` | Take every font off the layers |
| `Shift+Backspace` | Clear the search and every filter |
| `[` | Preview smaller |
| `]` | Preview larger |
| `Shift+[` | Preview smaller by 10 |
| `Shift+]` | Preview larger by 10 |
| `-` | Preview lighter |
| `=` | Preview bolder |
| `I` | Preview in italic, on or off |

**Font, Compare and Characters**

| Keys | What |
| --- | --- |
| `Z` | Select layer Z |
| `X` | Select layer X |
| `C` | Select layer C |
| `V` | Select layer V |
| `,` | Move the layer up |
| `.` | Move the layer down |
| `H` | Show or hide the layer in Compare and Characters |
| `A` | Add a layer |
| `Delete` or `Backspace` | Remove the layer |
| `F` | Pick the layer's font |
| `Shift+F` | Find a feature |
| `[` | Size down |
| `]` | Size up |
| `Shift+[` | Size down by 10 |
| `Shift+]` | Size up by 10 |
| `-` | Weight down |
| `=` | Weight up |
| `Shift+-` | Weight down by 100 |
| `Shift+=` | Weight up by 100 |

**Font and Compare**

| Keys | What |
| --- | --- |
| `Shift+E` | Edit the sample text |
| `I` | About the font, open or closed |

**Compare and Characters**

| Keys | What |
| --- | --- |
| `S` | Split the layers |
| `Shift+S` | Split into columns or rows |
| `O` | Overlay the layers |
| `T` | Overlay as tint |
| `D` | Overlay as difference |
| `M` | Match sizes to the first layer: off, x-height, cap height |

**Compare**

| Keys | What |
| --- | --- |
| `1` | Align naturally, each on its own |
| `2` | Align by lines |
| `3` | Align by words |
| `4` | Align by letters |

**Characters**

| Keys | What |
| --- | --- |
| `Shift+G` | Filter the characters: all, in every layer, in one alone… |

<!-- shortcuts:end -->

</details>

## Reference

See the [reference](docs/reference.md) for catalog sources, how the
font reader works, [known gaps](docs/reference.md#known-gaps) and
[the code layout](docs/reference.md#layout).

## License

[AGPL-3.0-only][license]. The UI uses Geist and Geist Mono. The wordmark uses
Jost by Owen Earl. All three fonts use the SIL Open Font License 1.1.
The icons come from [Lucide](https://lucide.dev) under the ISC license.
Font classes and descriptions come from
[fontex-db](https://github.com/keyclicker/fontex-db) under CC0 1.0.

[license]: LICENSE

<!-- SPDX-License-Identifier: AGPL-3.0-only -->
