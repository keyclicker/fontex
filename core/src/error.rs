//! Why a file could not be read as a font.

use std::fmt;

use serde::Serialize;

/// A file that could not be read. Reading never panics: every failure
/// is one of these.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "wasm", derive(tsify::Tsify))]
pub struct FontError {
    pub code: FontErrorCode,

    /// One sentence for a person, e.g. `The file ends before its
    /// 'glyf' table does`.
    pub message: String,
}

/// The kind of failure, for code to branch on.
///
/// - `not-a-font`: the file does not start like a TTF, OTF, TTC, WOFF
///   or WOFF2.
/// - `malformed`: it does, but is damaged, cut short or inconsistent.
/// - `no-such-face`: the face index is past the file's last face.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
#[cfg_attr(feature = "wasm", derive(tsify::Tsify))]
pub enum FontErrorCode {
    NotAFont,
    Malformed,
    NoSuchFace,
}

impl FontError {
    pub(crate) fn not_a_font() -> Self {
        Self {
            code: FontErrorCode::NotAFont,
            message: "Not a TTF, OTF, TTC, WOFF or WOFF2 file".into(),
        }
    }

    pub(crate) fn malformed(message: impl Into<String>) -> Self {
        Self {
            code: FontErrorCode::Malformed,
            message: message.into(),
        }
    }

    pub(crate) fn no_such_face(face: u32, face_count: u32) -> Self {
        let faces = if face_count == 1 { "face" } else { "faces" };

        Self {
            code: FontErrorCode::NoSuchFace,
            message: format!(
                "No face {face}: the file has {face_count} {faces}, \
                 numbered from 0"
            ),
        }
    }
}

impl fmt::Display for FontError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.message)
    }
}

impl std::error::Error for FontError {}
