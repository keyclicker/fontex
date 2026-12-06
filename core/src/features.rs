//! OpenType features, from the feature lists of `GSUB` and `GPOS`.

use std::collections::BTreeMap;

use skrifa::FontRef;
use skrifa::raw::TableProvider;
use skrifa::raw::tables::layout::{FeatureList, FeatureParams};
use skrifa::raw::types::{NameId, Tag};

use crate::feature_registry::{self, UNREGISTERED};
use crate::model::{Feature, FeatureDefault, LayoutTable};
use crate::names;
use crate::tables::{Warnings, tag_string};

/// First name ID a font may use for its own strings; a feature's UI
/// name below it is a placeholder, not a name.
const FIRST_FONT_NAME_ID: u16 = 256;

/// What the font itself says about one feature tag.
#[derive(Default)]
struct Found {
    tables: Vec<LayoutTable>,

    /// UI name of a stylistic set or character variant.
    name: Option<String>,

    /// Tooltip of a character variant.
    tooltip: Option<String>,
}

/// Read the features of `font`, one entry per tag, sorted by tag.
pub(crate) fn read(font: &FontRef, warnings: &mut Warnings) -> Vec<Feature> {
    let gsub = font.gsub().and_then(|gsub| gsub.feature_list());
    let gpos = font.gpos().and_then(|gpos| gpos.feature_list());

    let mut found = BTreeMap::new();

    for (table, tag, list) in [
        (LayoutTable::Gsub, "GSUB", gsub),
        (LayoutTable::Gpos, "GPOS", gpos),
    ] {
        if let Some(list) = warnings.optional(tag, list) {
            collect(font, table, &list, &mut found);
        }
    }

    found
        .into_iter()
        .map(|(tag, found)| describe(&tag_string(tag), found))
        .collect()
}

/// Add the features of one table's list to `found`.
fn collect(
    font: &FontRef,
    table: LayoutTable,
    list: &FeatureList,
    found: &mut BTreeMap<Tag, Found>,
) {
    // A tag repeats once per script and language that uses it
    for record in list.feature_records() {
        let entry = found.entry(record.feature_tag()).or_default();

        if !entry.tables.contains(&table) {
            entry.tables.push(table);
        }

        if entry.name.is_none() {
            let params = record
                .feature(list.offset_data())
                .ok()
                .and_then(|feature| feature.feature_params()?.ok());

            if let Some((name, tooltip)) = params.and_then(ui_name_ids) {
                entry.name = font_string(font, name);
                entry.tooltip = tooltip.and_then(|id| font_string(font, id));
            }
        }
    }
}

/// Name IDs of a feature's UI label and, if it has one, its tooltip.
fn ui_name_ids(params: FeatureParams) -> Option<(NameId, Option<NameId>)> {
    match params {
        FeatureParams::StylisticSet(set) => Some((set.ui_name_id(), None)),
        FeatureParams::CharacterVariant(variant) => Some((
            variant.feat_ui_label_name_id(),
            Some(variant.feat_ui_tooltip_text_name_id()),
        )),
        FeatureParams::Size(_) => None,
    }
}

/// A string the font defines itself, by name ID.
fn font_string(font: &FontRef, id: NameId) -> Option<String> {
    (id.to_u16() >= FIRST_FONT_NAME_ID)
        .then(|| names::string(font, id))
        .flatten()
}

/// Put the font's words and the registry's together.
fn describe(tag: &str, found: Found) -> Feature {
    let registered = feature_registry::lookup(tag);
    let named_by_font = found.name.is_some();

    let (name, description, default) = match registered {
        Some(entry) => (entry.name, entry.description, entry.default),
        None => (tag.to_owned(), UNREGISTERED, FeatureDefault::Off),
    };

    Feature {
        tag: tag.to_owned(),
        name: found.name.unwrap_or(name),
        description: found.tooltip.unwrap_or_else(|| description.to_owned()),
        default,
        tables: found.tables,
        named_by_font,
    }
}

// The collecting half is covered by `tests/fixtures.rs`, on real fonts
#[cfg(test)]
mod tests {
    use super::*;

    fn found(name: Option<&str>, tooltip: Option<&str>) -> Found {
        Found {
            tables: vec![LayoutTable::Gsub],
            name: name.map(str::to_owned),
            tooltip: tooltip.map(str::to_owned),
        }
    }

    #[test]
    fn a_registered_feature_gets_the_registry_entry() {
        let kern = describe("kern", found(None, None));

        assert_eq!(kern.name, "Kerning");
        assert_eq!(kern.default, FeatureDefault::On);
        assert!(!kern.named_by_font);
    }

    #[test]
    fn the_fonts_own_name_wins() {
        let set = describe("ss01", found(Some("Open digits"), None));

        assert_eq!(set.name, "Open digits");
        assert!(set.named_by_font);
        assert!(set.description.starts_with("A group of alternate glyphs"));

        let variant = describe("cv05", found(Some("l"), Some("With tail")));

        assert_eq!(variant.description, "With tail");
    }

    #[test]
    fn an_unregistered_feature_is_named_by_its_tag() {
        let custom = describe("ZZ01", found(None, None));

        assert_eq!(custom.name, "ZZ01");
        assert_eq!(custom.description, UNREGISTERED);
        assert_eq!(custom.default, FeatureDefault::Off);
    }
}
