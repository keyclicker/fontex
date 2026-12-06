//! The font-reading core of Fontex: a font file in, plain data out.
//!
//! ```no_run
//! let bytes = std::fs::read("Inter.ttf")?;
//! let info = fontex_core::read_font(&bytes, 0)?;
//!
//! println!("{:?}: {} axes", info.names.family, info.axes.len());
//! # Ok::<(), Box<dyn std::error::Error>>(())
//! ```
//!
//! [`read_font`] is the whole API. It takes TTF, OTF, TTC, WOFF and
//! WOFF2, and never panics on a damaged file: it returns a
//! [`FontError`].
//!
//! Parsing is Google's `fontations` (`read-fonts`, `skrifa`). The
//! crate is plain Rust, usable from any native program; the `wasm`
//! feature adds a thin `wasm-bindgen` layer ([`wasm`]) and the
//! TypeScript declarations of the model.
//!
//! # Layout
//!
//! - [`model`]: the data returned, and its documentation.
//! - `container`: the file formats; WOFF and WOFF2 are unwrapped
//!   into sfnt before anything is read.
//! - `names`, `metrics`, `variations`, `features`, `coverage`: one
//!   module per part of [`FontInfo`].
//!
//! # Later: glyph outlines
//!
//! [`Font`] is where they go: it holds the unwrapped sfnt, so an
//! `outline(glyph, location)` method can hand it to `skrifa` without
//! touching [`FontInfo`] or its callers.

mod container;
mod coverage;
mod error;
mod feature_registry;
mod features;
mod metrics;
pub mod model;
mod names;
mod tables;
mod variations;

#[cfg(feature = "wasm")]
pub mod wasm;

use std::borrow::Cow;

use skrifa::FontRef;
use skrifa::raw::{FileRef, TableProvider};

pub use error::{FontError, FontErrorCode};
pub use model::*;

use tables::{Warnings, tag_string};

/// Describe one face of a font file.
///
/// # Arguments
///
/// * `bytes` - The whole file: TTF, OTF, TTC, WOFF or WOFF2.
/// * `face` - Which face of a collection, from 0. Must be 0 for a
///   file that holds a single font.
///
/// # Errors
///
/// A [`FontError`] when the file is not a font, is damaged or cut
/// short, or has no face at that index. A table that is unreadable in
/// an otherwise sound font is not an error: see
/// [`FontInfo::warnings`].
pub fn read_font(bytes: &[u8], face: u32) -> Result<FontInfo, FontError> {
    Font::open(bytes, face)?.info()
}

/// One face of an opened font file.
///
/// Opening does the costly part once: telling the format, unwrapping
/// WOFF or WOFF2, checking the table directory.
pub struct Font<'a> {
    /// A whole TTF, OTF or TTC: the file itself, or what was inside
    /// its WOFF or WOFF2 wrapper.
    sfnt: Cow<'a, [u8]>,

    format: Format,
    face: u32,
    face_count: u32,
}

impl<'a> Font<'a> {
    /// Open the face at index `face` of the file in `bytes`.
    ///
    /// # Errors
    ///
    /// As [`read_font`].
    pub fn open(bytes: &'a [u8], face: u32) -> Result<Self, FontError> {
        let container::Unpacked { format, sfnt } = container::unpack(bytes)?;

        let face_count = match FileRef::new(&sfnt).map_err(damaged)? {
            FileRef::Font(_) => 1,
            FileRef::Collection(collection) => collection.len(),
        };

        if face_count == 0 {
            return Err(FontError::malformed("The collection has no fonts"));
        }
        if face >= face_count {
            return Err(FontError::no_such_face(face, face_count));
        }

        let font = Self {
            sfnt,
            format,
            face,
            face_count,
        };
        font.check_tables()?;

        Ok(font)
    }

    /// Describe the face.
    ///
    /// # Errors
    ///
    /// [`FontErrorCode::Malformed`] if the `head` table, which every
    /// font needs, is missing or unreadable.
    pub fn info(&self) -> Result<FontInfo, FontError> {
        let font = self.font_ref()?;
        let mut warnings = Warnings::default();

        let head = font.head().map_err(|error| {
            FontError::malformed(format!(
                "Can't read the 'head' table: {error}"
            ))
        })?;

        let (axes, instances) = variations::read(&font, &mut warnings);

        Ok(FontInfo {
            container: self.container(&font),
            names: names::read(&font),
            metrics: metrics::read(&font, &head, &mut warnings),
            axes,
            instances,
            features: features::read(&font, &mut warnings),
            coverage: coverage::read(&font),
            warnings: warnings.0,
        })
    }

    /// The face as `read-fonts` and `skrifa` see it. Cheap: it reads
    /// the table directory only.
    fn font_ref(&self) -> Result<FontRef<'_>, FontError> {
        FontRef::from_index(&self.sfnt, self.face).map_err(damaged)
    }

    /// Reject a file that ends before one of its tables does, in any
    /// face: a collection cut short is damaged even where the face
    /// asked for survived.
    fn check_tables(&self) -> Result<(), FontError> {
        let size = self.sfnt.len() as u64;

        for face in 0..self.face_count {
            let font =
                FontRef::from_index(&self.sfnt, face).map_err(damaged)?;
            let directory = font.table_directory();
            let records = directory.table_records();

            // `read-fonts` hands out as many records as the file holds
            if records.len() != usize::from(directory.num_tables()) {
                return Err(FontError::malformed(
                    "The file ends inside its table directory",
                ));
            }

            for record in records {
                let end =
                    u64::from(record.offset()) + u64::from(record.length());

                if end > size {
                    return Err(FontError::malformed(format!(
                        "The file ends before its '{}' table does",
                        tag_string(record.tag())
                    )));
                }
            }
        }

        Ok(())
    }

    fn container(&self, font: &FontRef) -> Container {
        let records = font.table_directory().table_records();
        let tables: Vec<_> = records.iter().map(|r| r.tag()).collect();

        let has = |tag: &[u8; 4]| tables.iter().any(|table| table == tag);

        let outlines = if has(b"glyf") {
            Outlines::Truetype
        } else if has(b"CFF2") {
            Outlines::Cff2
        } else if has(b"CFF ") {
            Outlines::Cff
        } else {
            Outlines::None
        };

        Container {
            format: self.format,
            outlines,
            face_count: self.face_count,
            face: self.face,
            tables: tables.into_iter().map(tag_string).collect(),
        }
    }
}

/// The error for a file whose structure `read-fonts` rejects.
fn damaged(error: skrifa::raw::ReadError) -> FontError {
    FontError::malformed(format!("The font file is damaged: {error}"))
}
