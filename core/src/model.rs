//! The description of a font, as plain data.
//!
//! Every type serializes with `serde` to the same JSON on every
//! target, and its doc comments become the TSDoc of the TypeScript
//! declarations the `wasm` feature generates. A missing value is
//! `null`, never an absent key.
//!
//! Lengths are in font design units unless a field says otherwise.

use serde::Serialize;

/// Derive `Serialize`, camelCase keys and the TypeScript declaration.
macro_rules! model {
    ($($item:item)*) => {$(
        #[derive(Debug, Clone, PartialEq, Serialize)]
        #[serde(rename_all = "camelCase")]
        #[cfg_attr(feature = "wasm", derive(tsify::Tsify))]
        #[cfg_attr(feature = "wasm", tsify(missing_as_null))]
        $item
    )*};
}

/// Same, for an enum that is one lowercase word in JSON.
macro_rules! model_enum {
    ($($item:item)*) => {$(
        #[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
        #[serde(rename_all = "lowercase")]
        #[cfg_attr(feature = "wasm", derive(tsify::Tsify))]
        $item
    )*};
}

// ---------------------------------------------------------------------
// The whole font
// ---------------------------------------------------------------------

model! {
    /// One face of a font file, described.
    ///
    /// Metrics, names and coverage are those of the default location
    /// of a variable font.
    pub struct FontInfo {
        pub container: Container,
        pub names: Names,
        pub metrics: Metrics,

        /// Variation axes, in `fvar` order. Empty for a static font.
        pub axes: Vec<Axis>,

        /// Named instances, in `fvar` order.
        pub instances: Vec<NamedInstance>,

        /// OpenType features of `GSUB` and `GPOS`, one entry per tag,
        /// sorted by tag.
        pub features: Vec<Feature>,

        pub coverage: Coverage,

        /// Tables that were present but unreadable, as
        /// `<tag>: <reason>`. What they would have filled in is empty
        /// or `null`.
        pub warnings: Vec<String>,
    }
}

// ---------------------------------------------------------------------
// Container
// ---------------------------------------------------------------------

model! {
    /// The file around the font.
    pub struct Container {
        pub format: Format,
        pub outlines: Outlines,

        /// Faces in the file: 1 unless it is a collection.
        pub face_count: u32,

        /// Index of the face this description is of.
        pub face: u32,

        /// Tags of the face's tables, in directory order, e.g. `OS/2`,
        /// `cvt ` (tags keep their padding spaces).
        pub tables: Vec<String>,
    }
}

model_enum! {
    /// File format. A collection is `ttc` whatever its outlines are;
    /// a WOFF or WOFF2 file is named for its wrapper, even around a
    /// collection.
    pub enum Format {
        Ttf,
        Otf,
        Ttc,
        Woff,
        Woff2,
    }

    /// How glyph shapes are stored: `truetype` is quadratic `glyf`
    /// outlines, `cff` and `cff2` are cubic. `none` means bitmaps,
    /// SVG or no glyphs at all.
    pub enum Outlines {
        Truetype,
        Cff,
        Cff2,
        None,
    }
}

// ---------------------------------------------------------------------
// Names
// ---------------------------------------------------------------------

model! {
    /// Strings of the `name` table, in English where the font has it,
    /// else in its first language.
    pub struct Names {
        /// Typographic family (name ID 16), else the legacy family
        /// (ID 1), which may carry the weight: `Inter Light`.
        pub family: Option<String>,

        /// Typographic style (ID 17), else the legacy one (ID 2).
        pub style: Option<String>,

        /// ID 4, e.g. `Inter Light Italic`.
        pub full_name: Option<String>,

        /// ID 6, e.g. `Inter-LightItalic`.
        pub postscript_name: Option<String>,

        /// ID 5, as written: often `Version 4.001;git-9221beed3`.
        pub version: Option<String>,

        pub designer: Option<String>,
        pub designer_url: Option<String>,
        pub manufacturer: Option<String>,
        pub manufacturer_url: Option<String>,

        /// Licence text or summary (ID 13). Can run to pages.
        pub license: Option<String>,
        pub license_url: Option<String>,

        pub description: Option<String>,
        pub copyright: Option<String>,
        pub trademark: Option<String>,

        /// The designer's own specimen text (ID 19).
        pub sample_text: Option<String>,
    }
}

// ---------------------------------------------------------------------
// Metrics
// ---------------------------------------------------------------------

model! {
    /// Font-wide measurements, in font design units.
    pub struct Metrics {
        /// Design units per em: divide a length by it, multiply by the
        /// font size.
        pub units_per_em: u16,

        /// Number of glyphs, `.notdef` included.
        pub glyph_count: u32,

        /// The line metrics FreeType-based engines lay text out with
        /// (Chrome and Firefox on Linux and Android): one of the three
        /// sets below, picked by `lineSource`. `null` when the font
        /// has none of them.
        pub line: Option<LineMetrics>,

        /// Which set `line` is. Other engines pick differently: Apple
        /// platforms use `hhea`; DirectWrite uses `typo` when
        /// `useTypoMetrics` is set, else `win`.
        pub line_source: Option<LineSource>,

        /// Ascender, descender and line gap of the `hhea` table.
        pub hhea: Option<LineMetrics>,

        /// `sTypoAscender`, `sTypoDescender`, `sTypoLineGap` of `OS/2`.
        pub typo: Option<LineMetrics>,

        /// `usWinAscent` and `usWinDescent` of `OS/2`: the clipping
        /// box on Windows. The line gap is 0: it has none.
        pub win: Option<LineMetrics>,

        /// The font asks for `typo` as its line metrics (`OS/2`
        /// `fsSelection` bit 7).
        pub use_typo_metrics: bool,

        /// Height of a lowercase x (`OS/2` version 2 and up).
        pub x_height: Option<i16>,

        /// Height of a flat capital such as H (`OS/2` version 2 and
        /// up).
        pub cap_height: Option<i16>,

        /// Slant in degrees counter-clockwise from upright: negative
        /// for a font that leans right.
        pub italic_angle: Option<f64>,

        pub underline: Option<Stroke>,
        pub strikeout: Option<Stroke>,

        /// Average advance width of the glyphs (`OS/2`).
        pub avg_char_width: Option<i16>,

        /// Widest advance width (`hhea`).
        pub max_advance_width: Option<u16>,

        /// 1 to 1000: 400 is regular, 700 bold (`OS/2`).
        pub weight_class: Option<u16>,

        /// 1 to 9: 5 is normal, 3 condensed, 7 expanded (`OS/2`).
        pub width_class: Option<u16>,

        /// The font says every glyph has the same advance (`post`).
        pub fixed_pitch: bool,

        /// Box around every glyph of the font (`head`).
        pub bounding_box: BoundingBox,
    }

    /// One table's idea of a line of text.
    pub struct LineMetrics {
        /// Above the baseline; positive.
        pub ascender: i32,

        /// Below the baseline; negative, in every set (`usWinDescent`
        /// is stored positive and negated here).
        pub descender: i32,

        /// Extra space between lines.
        pub line_gap: i32,
    }

    /// A horizontal line through the text.
    pub struct Stroke {
        /// Centre of the stroke for a strikeout, its top for an
        /// underline; from the baseline, positive is up.
        pub position: i16,
        pub thickness: i16,
    }

    pub struct BoundingBox {
        pub x_min: i16,
        pub y_min: i16,
        pub x_max: i16,
        pub y_max: i16,
    }
}

model_enum! {
    /// A set of line metrics: the `hhea` table, or the `typo` or `win`
    /// fields of `OS/2`.
    pub enum LineSource {
        Hhea,
        Typo,
        Win,
    }
}

// ---------------------------------------------------------------------
// Variations
// ---------------------------------------------------------------------

model! {
    /// One variation axis of the `fvar` table.
    pub struct Axis {
        /// Four-character tag, e.g. `wght`.
        pub tag: String,

        /// The font's own name for the axis, e.g. `Optical Size`.
        pub name: Option<String>,

        pub min: f64,
        pub default: f64,
        pub max: f64,

        /// The font asks apps not to show this axis to users.
        pub hidden: bool,
    }

    /// A named point in the design space, e.g. `SemiBold Italic`.
    pub struct NamedInstance {
        pub name: Option<String>,
        pub postscript_name: Option<String>,

        /// One value per axis: `coordinates[i]` is on `axes[i]`.
        pub coordinates: Vec<f64>,
    }
}

// ---------------------------------------------------------------------
// Features
// ---------------------------------------------------------------------

model! {
    /// One OpenType feature.
    pub struct Feature {
        /// Four-character tag, e.g. `ss01`: what CSS
        /// `font-feature-settings` takes.
        pub tag: String,

        /// Name for a list. The font's own UI name for a stylistic set
        /// or character variant that has one (see `namedByFont`), else
        /// the registered name; the tag for an unregistered feature.
        pub name: String,

        /// One line on what it does.
        pub description: String,

        /// Whether a browser applies it unasked.
        pub default: FeatureDefault,

        /// The layout tables that have it.
        pub tables: Vec<LayoutTable>,

        /// `name` is the font's own.
        pub named_by_font: bool,
    }
}

model_enum! {
    /// What a browser does with a feature nobody asked for.
    ///
    /// - `on`: applied to all text; CSS can switch it off.
    /// - `off`: applied only when CSS asks.
    /// - `shaper`: the shaping engine applies it where the script,
    ///   direction or context needs it (Arabic joining forms, Indic
    ///   conjuncts, vertical text). Not something to offer a toggle
    ///   for.
    pub enum FeatureDefault {
        On,
        Off,
        Shaper,
    }
}

/// A layout table: `GSUB` swaps glyphs, `GPOS` moves them.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "UPPERCASE")]
#[cfg_attr(feature = "wasm", derive(tsify::Tsify))]
pub enum LayoutTable {
    Gsub,
    Gpos,
}

// ---------------------------------------------------------------------
// Coverage
// ---------------------------------------------------------------------

model! {
    /// The Unicode code points the font has a glyph for.
    pub struct Coverage {
        /// How many code points.
        pub count: u32,

        /// Runs of consecutive code points as `[first, last]`, both
        /// included, ascending and never touching.
        pub ranges: Vec<(u32, u32)>,
    }
}
