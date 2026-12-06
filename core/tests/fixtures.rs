//! `read_font` on the test fonts: every container, a variable font,
//! features the font names itself, a collection.
//!
//! The expected values are the ones `tests/fixtures/make.py` sets.

mod common;

use common::fixture;
use fontex_core::{
    FeatureDefault, FontErrorCode, FontInfo, Format, LayoutTable, LineMetrics,
    LineSource, Outlines, read_font,
};

fn read(name: &str, face: u32) -> FontInfo {
    read_font(&fixture(name), face).unwrap_or_else(|e| panic!("{name}: {e}"))
}

// ---------------------------------------------------------------------
// Containers
// ---------------------------------------------------------------------

#[test]
fn names_the_container_and_its_outlines() {
    let cases = [
        ("variable.ttf", Format::Ttf, Outlines::Truetype),
        ("variable.woff", Format::Woff, Outlines::Truetype),
        ("variable.woff2", Format::Woff2, Outlines::Truetype),
        ("static.otf", Format::Otf, Outlines::Cff),
    ];

    for (name, format, outlines) in cases {
        let container = read(name, 0).container;

        assert_eq!(container.format, format, "{name}");
        assert_eq!(container.outlines, outlines, "{name}");
        assert_eq!((container.face, container.face_count), (0, 1), "{name}");
    }
}

#[test]
fn lists_the_tables_with_their_padding() {
    let tables = read("static.otf", 0).container.tables;

    assert!(tables.contains(&"CFF ".to_owned()), "{tables:?}");
    assert!(tables.contains(&"OS/2".to_owned()), "{tables:?}");
}

#[test]
fn woff_and_woff2_hold_the_same_font_as_the_ttf() {
    let plain = read("variable.ttf", 0);

    for name in ["variable.woff", "variable.woff2"] {
        let packed = read(name, 0);

        assert_eq!(packed.names, plain.names, "{name}");
        assert_eq!(packed.metrics, plain.metrics, "{name}");
        assert_eq!(packed.axes, plain.axes, "{name}");
        assert_eq!(packed.instances, plain.instances, "{name}");
        assert_eq!(packed.features, plain.features, "{name}");
        assert_eq!(packed.coverage, plain.coverage, "{name}");
        assert_eq!(packed.warnings, plain.warnings, "{name}");
    }
}

#[test]
fn reads_each_face_of_a_collection() {
    let first = read("collection.ttc", 0);
    let second = read("collection.ttc", 1);

    assert_eq!(first.container.format, Format::Ttc);
    assert_eq!(first.container.face_count, 2);
    assert_eq!(first.container.outlines, Outlines::Truetype);
    assert_eq!(first.names, read("variable.ttf", 0).names);

    assert_eq!(second.container.face, 1);
    assert_eq!(second.container.outlines, Outlines::Cff);
    assert_eq!(second.names, read("static.otf", 0).names);
    assert_eq!(second.metrics, read("static.otf", 0).metrics);
}

#[test]
fn a_face_past_the_last_is_an_error() {
    let collection = read_font(&fixture("collection.ttc"), 2).unwrap_err();
    let single = read_font(&fixture("variable.ttf"), 1).unwrap_err();

    assert_eq!(collection.code, FontErrorCode::NoSuchFace);
    assert!(collection.message.contains("2 faces"), "{collection}");
    assert_eq!(single.code, FontErrorCode::NoSuchFace);
}

// ---------------------------------------------------------------------
// Names
// ---------------------------------------------------------------------

#[test]
fn prefers_typographic_names() {
    let names = read("variable.ttf", 0).names;

    // IDs 16 and 17, over "Fontex Test Thin" and "Regular"
    assert_eq!(names.family.as_deref(), Some("Fontex Test"));
    assert_eq!(names.style.as_deref(), Some("Thin"));

    assert_eq!(names.full_name.as_deref(), Some("Fontex Test Thin"));
    assert_eq!(names.postscript_name.as_deref(), Some("FontexTest-Thin"));
    assert_eq!(names.version.as_deref(), Some("Version 1.500"));
    assert_eq!(names.designer.as_deref(), Some("A Script"));
    assert_eq!(names.manufacturer.as_deref(), Some("Fontex"));
    assert_eq!(names.description.as_deref(), Some("Boxes, for tests."));
    assert_eq!(names.sample_text.as_deref(), Some("Aa Vb c"));
    assert_eq!(names.trademark, None);

    assert_eq!(
        names.license.as_deref(),
        Some("Licensed with the repository.")
    );
    assert_eq!(
        names.license_url.as_deref(),
        Some("https://example.com/license")
    );
    assert_eq!(
        names.copyright.as_deref(),
        Some("Copyright 2026 The Fontex Authors")
    );
}

#[test]
fn falls_back_to_legacy_names() {
    let names = read("static.otf", 0).names;

    assert_eq!(names.family.as_deref(), Some("Fontex Test CFF"));
    assert_eq!(names.style.as_deref(), Some("Bold"));
    assert_eq!(names.designer, None);
}

// ---------------------------------------------------------------------
// Metrics
// ---------------------------------------------------------------------

fn line(ascender: i32, descender: i32, line_gap: i32) -> Option<LineMetrics> {
    Some(LineMetrics {
        ascender,
        descender,
        line_gap,
    })
}

#[test]
fn reads_every_set_of_line_metrics() {
    let metrics = read("variable.ttf", 0).metrics;

    assert_eq!(metrics.hhea, line(800, -200, 30));
    assert_eq!(metrics.typo, line(750, -250, 100));
    assert_eq!(metrics.win, line(900, -300, 0));

    // The font sets USE_TYPO_METRICS
    assert!(metrics.use_typo_metrics);
    assert_eq!(metrics.line_source, Some(LineSource::Typo));
    assert_eq!(metrics.line, metrics.typo);
}

#[test]
fn line_metrics_default_to_hhea() {
    let metrics = read("static.otf", 0).metrics;

    assert!(!metrics.use_typo_metrics);
    assert_eq!(metrics.line_source, Some(LineSource::Hhea));
    assert_eq!(metrics.line, line(820, -180, 0));
    assert_eq!(metrics.typo, line(700, -300, 200));
}

#[test]
fn reads_the_other_metrics() {
    let metrics = read("variable.ttf", 0).metrics;

    assert_eq!(metrics.units_per_em, 1000);
    assert_eq!(metrics.glyph_count, 8);
    assert_eq!(metrics.x_height, Some(520));
    assert_eq!(metrics.cap_height, Some(700));
    assert_eq!(metrics.italic_angle, Some(-9.4));
    assert_eq!(metrics.avg_char_width, Some(600));
    assert_eq!(metrics.max_advance_width, Some(600));
    assert_eq!(metrics.weight_class, Some(100));
    assert_eq!(metrics.width_class, Some(5));
    assert!(metrics.fixed_pitch);

    let underline = metrics.underline.unwrap();
    let strikeout = metrics.strikeout.unwrap();

    assert_eq!((underline.position, underline.thickness), (-75, 50));
    assert_eq!((strikeout.position, strikeout.thickness), (260, 50));

    // Glyphs are boxes from x=50 to 500, the tallest 640 high
    let bounds = metrics.bounding_box;

    assert_eq!((bounds.x_min, bounds.y_min), (50, 0));
    assert_eq!((bounds.x_max, bounds.y_max), (500, 640));
}

#[test]
fn an_old_os2_table_has_no_x_height() {
    let metrics = read("static.otf", 0).metrics;

    assert_eq!(metrics.x_height, None);
    assert_eq!(metrics.cap_height, None);
    assert_eq!(metrics.weight_class, Some(700));
    assert_eq!(metrics.width_class, Some(3));
    assert!(!metrics.fixed_pitch);
}

// ---------------------------------------------------------------------
// Variations
// ---------------------------------------------------------------------

#[test]
fn reads_axes_with_the_fonts_names() {
    let axes = read("variable.ttf", 0).axes;
    let [weight, optical_size] = &axes[..] else {
        panic!("expected two axes: {axes:?}");
    };

    assert_eq!(weight.tag, "wght");
    assert_eq!(weight.name.as_deref(), Some("Weight"));
    assert_eq!(
        (weight.min, weight.default, weight.max),
        (100.0, 100.0, 900.0)
    );
    assert!(!weight.hidden);

    assert_eq!(optical_size.tag, "opsz");
    assert_eq!(optical_size.name.as_deref(), Some("Optical Size"));
    assert_eq!(
        (optical_size.min, optical_size.default, optical_size.max),
        (8.0, 14.0, 144.0)
    );
    assert!(optical_size.hidden);
}

#[test]
fn reads_named_instances_in_axis_order() {
    let instances = read("variable.ttf", 0).instances;
    let [thin, black] = &instances[..] else {
        panic!("expected two instances: {instances:?}");
    };

    assert_eq!(thin.name.as_deref(), Some("Thin"));
    assert_eq!(thin.coordinates, [100.0, 14.0]);

    assert_eq!(black.name.as_deref(), Some("Black Display"));
    assert_eq!(black.coordinates, [900.0, 62.5]);
}

#[test]
fn a_static_font_has_no_axes() {
    let info = read("static.otf", 0);

    assert!(info.axes.is_empty());
    assert!(info.instances.is_empty());
}

// ---------------------------------------------------------------------
// Features
// ---------------------------------------------------------------------

#[test]
fn lists_each_feature_once_sorted_by_tag() {
    let features = read("variable.ttf", 0).features;
    let tags: Vec<_> = features.iter().map(|f| f.tag.as_str()).collect();

    // `latn` and `DFLT` both list every one of them
    assert_eq!(tags, ["XTRA", "cv01", "kern", "ss01"]);
}

#[test]
fn stylistic_sets_and_variants_carry_the_fonts_names() {
    let features = read("variable.ttf", 0).features;
    let get = |tag| features.iter().find(|f| f.tag == tag).unwrap();

    let set = get("ss01");

    assert_eq!(set.name, "Boxy a");
    assert!(set.named_by_font);
    assert_eq!(set.default, FeatureDefault::Off);
    assert_eq!(set.tables, [LayoutTable::Gsub]);

    let variant = get("cv01");

    assert_eq!(variant.name, "Alternate a");
    assert_eq!(variant.description, "The a, as a box");
    assert!(variant.named_by_font);
}

#[test]
fn registered_features_get_built_in_names() {
    let features = read("variable.ttf", 0).features;
    let kern = features.iter().find(|f| f.tag == "kern").unwrap();

    assert_eq!(kern.name, "Kerning");
    assert_eq!(kern.default, FeatureDefault::On);
    assert_eq!(kern.tables, [LayoutTable::Gpos]);
    assert!(!kern.named_by_font);
    assert!(kern.description.starts_with("Adjusts the space"));
}

#[test]
fn a_feature_in_both_tables_names_both() {
    let features = read("variable.ttf", 0).features;
    let custom = features.iter().find(|f| f.tag == "XTRA").unwrap();

    assert_eq!(custom.tables, [LayoutTable::Gsub, LayoutTable::Gpos]);
    assert_eq!(custom.name, "XTRA");
}

#[test]
fn a_font_without_layout_tables_has_no_features() {
    let info = read("static.otf", 0);

    assert!(info.features.is_empty());
    assert!(info.warnings.is_empty());
}

// ---------------------------------------------------------------------
// Coverage
// ---------------------------------------------------------------------

#[test]
fn covers_the_mapped_code_points_as_ranges() {
    let coverage = read("variable.ttf", 0).coverage;

    // space, A, V, a b c, Omega
    assert_eq!(
        coverage.ranges,
        [
            (0x20, 0x20),
            (0x41, 0x41),
            (0x56, 0x56),
            (0x61, 0x63),
            (0x3a9, 0x3a9)
        ]
    );
    assert_eq!(coverage.count, 7);
}

// ---------------------------------------------------------------------
// JSON
// ---------------------------------------------------------------------

#[test]
fn serializes_to_camel_case_with_nulls() {
    let json = serde_json::to_value(read("static.otf", 0)).unwrap();

    assert_eq!(json["container"]["format"], "otf");
    assert_eq!(json["container"]["faceCount"], 1);
    assert_eq!(json["metrics"]["lineSource"], "hhea");
    assert_eq!(json["metrics"]["unitsPerEm"], 1000);
    assert_eq!(json["coverage"]["ranges"][3], serde_json::json!([97, 99]));

    // Missing is `null`, not an absent key
    assert!(json["names"]["designer"].is_null());
    assert!(json["names"].as_object().unwrap().contains_key("designer"));
    assert!(json["metrics"]["xHeight"].is_null());
}

#[test]
fn serializes_features_the_way_css_spells_them() {
    let json = serde_json::to_value(read("variable.ttf", 0)).unwrap();
    let kern = &json["features"][2];

    assert_eq!(kern["tag"], "kern");
    assert_eq!(kern["default"], "on");
    assert_eq!(kern["tables"], serde_json::json!(["GPOS"]));
    assert_eq!(kern["namedByFont"], false);
}
