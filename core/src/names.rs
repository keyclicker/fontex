//! Strings of the `name` table.

use skrifa::raw::types::NameId;
use skrifa::{FontRef, MetadataProvider};

use crate::model::Names;

/// Name IDs of the OpenType `name` table.
mod id {
    pub const COPYRIGHT: u16 = 0;
    pub const FAMILY: u16 = 1;
    pub const STYLE: u16 = 2;
    pub const FULL_NAME: u16 = 4;
    pub const VERSION: u16 = 5;
    pub const POSTSCRIPT_NAME: u16 = 6;
    pub const TRADEMARK: u16 = 7;
    pub const MANUFACTURER: u16 = 8;
    pub const DESIGNER: u16 = 9;
    pub const DESCRIPTION: u16 = 10;
    pub const MANUFACTURER_URL: u16 = 11;
    pub const DESIGNER_URL: u16 = 12;
    pub const LICENSE: u16 = 13;
    pub const LICENSE_URL: u16 = 14;
    pub const TYPOGRAPHIC_FAMILY: u16 = 16;
    pub const TYPOGRAPHIC_STYLE: u16 = 17;
    pub const SAMPLE_TEXT: u16 = 19;
}

/// The font's string for a name ID: English if it has one, else its
/// first language. `None` when absent or blank.
pub(crate) fn string(font: &FontRef, id: NameId) -> Option<String> {
    let string = font.localized_strings(id).english_or_first()?;
    let text: String = string.chars().collect();
    let text = text.trim();

    (!text.is_empty()).then(|| text.to_owned())
}

/// Read the names a person looks for in a font.
pub(crate) fn read(font: &FontRef) -> Names {
    let get = |id: u16| string(font, NameId::new(id));

    Names {
        family: get(id::TYPOGRAPHIC_FAMILY).or_else(|| get(id::FAMILY)),
        style: get(id::TYPOGRAPHIC_STYLE).or_else(|| get(id::STYLE)),
        full_name: get(id::FULL_NAME),
        postscript_name: get(id::POSTSCRIPT_NAME),
        version: get(id::VERSION),
        designer: get(id::DESIGNER),
        designer_url: get(id::DESIGNER_URL),
        manufacturer: get(id::MANUFACTURER),
        manufacturer_url: get(id::MANUFACTURER_URL),
        license: get(id::LICENSE),
        license_url: get(id::LICENSE_URL),
        description: get(id::DESCRIPTION),
        copyright: get(id::COPYRIGHT),
        trademark: get(id::TRADEMARK),
        sample_text: get(id::SAMPLE_TEXT),
    }
}
