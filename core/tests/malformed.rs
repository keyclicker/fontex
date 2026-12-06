//! Damaged input: an error, never a panic.

mod common;

use common::{FIXTURES, fixture};
use fontex_core::{FontErrorCode, read_font};

#[test]
fn rejects_what_is_not_a_font() {
    let cases: [&[u8]; 6] = [
        b"",
        b"wOF",
        b"<!doctype html><title>404</title>",
        b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR",
        b"%!PS-AdobeFont-1.0: Times 001.0",
        &[0xff; 64],
    ];

    for bytes in cases {
        let error = read_font(bytes, 0).unwrap_err();

        assert_eq!(error.code, FontErrorCode::NotAFont, "{bytes:?}");
        assert!(error.message.contains("WOFF2"), "{error}");
    }
}

#[test]
fn rejects_a_bare_signature() {
    let signatures: [&[u8]; 6] =
        [&[0, 1, 0, 0], b"true", b"OTTO", b"ttcf", b"wOFF", b"wOF2"];

    for signature in signatures {
        let error = read_font(signature, 0).unwrap_err();

        assert_eq!(error.code, FontErrorCode::Malformed, "{signature:?}");
    }
}

/// Every prefix of every fixture is a file cut short.
#[test]
fn rejects_every_truncation() {
    for name in FIXTURES {
        let bytes = fixture(name);

        // An sfnt pads its last table to 4 bytes: a file that lost
        // only that padding lost nothing
        let padding = if name.contains("woff") { 0 } else { 3 };

        for length in 0..bytes.len() - padding {
            let result = read_font(&bytes[..length], 0);

            assert!(result.is_err(), "{name} cut to {length} bytes was read");
        }
    }
}

#[test]
fn names_the_table_a_cut_file_lacks() {
    let bytes = fixture("variable.ttf");
    let error = read_font(&bytes[..bytes.len() / 2], 0).unwrap_err();

    assert_eq!(error.code, FontErrorCode::Malformed);
    assert!(error.message.contains("ends before"), "{error}");
}

/// A font whose `head` table is gone is not worth describing.
#[test]
fn rejects_a_font_without_head() {
    let mut bytes = fixture("variable.ttf");
    let tag = bytes.windows(4).position(|tag| tag == b"head").unwrap();

    bytes[tag..tag + 4].copy_from_slice(b"hEAD");

    let error = read_font(&bytes, 0).unwrap_err();

    assert_eq!(error.code, FontErrorCode::Malformed);
    assert!(error.message.contains("'head'"), "{error}");
}

/// An unreadable table the font can do without is a warning.
#[test]
fn warns_about_an_unreadable_optional_table() {
    let mut bytes = fixture("variable.ttf");
    let info = read_font(&bytes, 0).unwrap();

    // Point the `fvar` record at a table of zero bytes
    let record = bytes.windows(4).position(|tag| tag == b"fvar").unwrap();
    bytes[record + 12..record + 16].copy_from_slice(&[0; 4]);

    let damaged = read_font(&bytes, 0).unwrap();

    assert!(damaged.axes.is_empty());
    assert_eq!(damaged.names, info.names);
    assert!(damaged.warnings[0].starts_with("fvar: "), "{damaged:?}");
}

/// Flip bytes at random: whatever comes out, it must come out.
#[test]
fn survives_random_damage() {
    for name in FIXTURES {
        damage(&fixture(name), 4000);
    }
}

/// The same on fonts of your own:
/// `FONTEX_FUZZ=a.ttf:b.woff2 cargo test --release -- --ignored`.
#[test]
#[ignore = "needs FONTEX_FUZZ"]
fn survives_random_damage_to_real_fonts() {
    let paths = std::env::var("FONTEX_FUZZ").expect("FONTEX_FUZZ");

    for path in paths.split(':') {
        let bytes = std::fs::read(path).unwrap();

        damage(&bytes, 300);

        // Cut it at a spread of lengths too
        for step in 0..200 {
            let _ = read_font(&bytes[..bytes.len() * step / 200], 0);
        }
    }
}

/// Read `rounds` damaged copies of `bytes`, on both faces a fixture
/// may have. Seeded: a failure repeats.
fn damage(bytes: &[u8], rounds: u32) {
    let mut random = Xorshift(0x9e37_79b9_7f4a_7c15);

    for _ in 0..rounds {
        let mut damaged = bytes.to_vec();

        for _ in 0..1 + random.below(4) {
            let at = random.below(damaged.len());
            damaged[at] = random.below(256) as u8;
        }

        let _ = read_font(&damaged, 0);
        let _ = read_font(&damaged, 1);
    }
}

/// A tiny random number generator: tests need no crate for this.
struct Xorshift(u64);

impl Xorshift {
    fn below(&mut self, bound: usize) -> usize {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;

        (self.0 % bound as u64) as usize
    }
}
