//! The WebAssembly face of the crate: [`read_font`](crate::read_font)
//! for JavaScript.
//!
//! Results cross the boundary as one JSON string, the same JSON a
//! native caller gets from `serde`. That costs one `JSON.parse`, and
//! spares a call into JavaScript per field.

use serde::Serialize;
use tsify::Tsify;
use wasm_bindgen::prelude::*;

use crate::{FontError, FontInfo};

/// What `readFont` returns, as JSON: `{"ok": ...}` or `{"error": ...}`.
#[derive(Serialize, Tsify)]
#[serde(rename_all = "camelCase")]
pub enum ReadOutcome {
    Ok(FontInfo),
    Error(FontError),
}

/// Describe one face of a font file.
///
/// @param bytes - The whole file: TTF, OTF, TTC, WOFF or WOFF2.
/// @param face - Which face of a collection, from 0.
/// @returns A `ReadOutcome` as JSON. A bad file is an `error`
///   outcome, never an exception.
#[wasm_bindgen(js_name = readFont)]
pub fn read_font(bytes: &[u8], face: u32) -> String {
    let outcome = match crate::read_font(bytes, face) {
        Ok(info) => ReadOutcome::Ok(info),
        Err(error) => ReadOutcome::Error(error),
    };

    // Plain structs of strings and numbers: serializing can't fail
    serde_json::to_string(&outcome).unwrap_or_else(|_| {
        r#"{"error":{"code":"malformed","message":"Unreadable font"}}"#.into()
    })
}
