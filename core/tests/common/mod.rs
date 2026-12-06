//! The test fonts; `tests/fixtures/make.py` writes them.

use std::path::Path;

/// Every fixture, by file name.
#[allow(dead_code)] // each test binary uses its own half of this module
pub const FIXTURES: [&str; 5] = [
    "variable.ttf",
    "variable.woff",
    "variable.woff2",
    "static.otf",
    "collection.ttc",
];

/// Read one fixture's bytes.
pub fn fixture(name: &str) -> Vec<u8> {
    let path = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("tests/fixtures")
        .join(name);

    std::fs::read(&path).unwrap_or_else(|error| panic!("{path:?}: {error}"))
}
