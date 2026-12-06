//! Containers: tell the file format, and unwrap WOFF and WOFF2 into
//! the sfnt (TTF, OTF or TTC) inside.

use std::borrow::Cow;
use std::error::Error;

use crate::error::FontError;
use crate::model::Format;

/// A font file with its wrapper taken off.
pub(crate) struct Unpacked<'a> {
    pub format: Format,

    /// A whole TTF, OTF or TTC. Borrowed unless it had to be unpacked.
    pub sfnt: Cow<'a, [u8]>,
}

/// Most bytes a WOFF may inflate to: `wuff`'s own cap for WOFF2, and
/// far above any real font. Stops a zip bomb from eating the heap.
const MAX_INFLATED: usize = 128 * 1024 * 1024;

/// Read the signature of `bytes` and unwrap what it announces.
pub(crate) fn unpack(bytes: &[u8]) -> Result<Unpacked<'_>, FontError> {
    let signature = bytes.get(..4).ok_or_else(FontError::not_a_font)?;

    let (format, sfnt) = match signature {
        [0, 1, 0, 0] | b"true" => (Format::Ttf, Cow::Borrowed(bytes)),
        b"OTTO" => (Format::Otf, Cow::Borrowed(bytes)),
        b"ttcf" => (Format::Ttc, Cow::Borrowed(bytes)),
        b"wOFF" => (Format::Woff, Cow::Owned(unpack_woff(bytes)?)),
        b"wOF2" => (Format::Woff2, Cow::Owned(unpack_woff2(bytes)?)),
        _ => return Err(FontError::not_a_font()),
    };

    Ok(Unpacked { format, sfnt })
}

/// WOFF: each table zlib-packed on its own.
fn unpack_woff(bytes: &[u8]) -> Result<Vec<u8>, FontError> {
    let mut budget = MAX_INFLATED;

    // Inflate one table, which the directory says is `length` long
    let mut inflate = |packed: &[u8], length: usize| {
        if length > budget {
            return Err(Box::<dyn Error>::from("tables too large"));
        }
        budget -= length;

        miniz_oxide::inflate::decompress_to_vec_zlib_with_limit(packed, length)
            .map_err(|_| Box::<dyn Error>::from("bad zlib stream"))
    };

    wuff::decompress_woff1_with_custom_z(bytes, &mut inflate)
        .map_err(|_| FontError::malformed("The WOFF file is damaged"))
}

/// WOFF2: one Brotli stream, with `glyf`, `loca` and `hmtx` in a
/// compact form that `wuff` turns back into the real tables.
fn unpack_woff2(bytes: &[u8]) -> Result<Vec<u8>, FontError> {
    wuff::decompress_woff2(bytes)
        .map_err(|_| FontError::malformed("The WOFF2 file is damaged"))
}
