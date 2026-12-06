//! Helpers every table reader shares.

use skrifa::raw::ReadError;
use skrifa::raw::types::{Fixed, Tag};

/// Tables that were there but could not be read.
#[derive(Default)]
pub(crate) struct Warnings(pub Vec<String>);

impl Warnings {
    /// Unwrap a table the font may do without: `None` if it is absent,
    /// `None` and a warning if it is unreadable.
    pub fn optional<T>(
        &mut self,
        tag: &str,
        table: Result<T, ReadError>,
    ) -> Option<T> {
        match table {
            Ok(table) => Some(table),
            Err(ReadError::TableIsMissing(_)) => None,
            Err(error) => {
                self.0.push(format!("{tag}: {error}"));
                None
            }
        }
    }
}

/// A tag as text. Bytes outside printable ASCII become `?`, so a
/// damaged tag can't smuggle control characters into the UI.
pub(crate) fn tag_string(tag: Tag) -> String {
    tag.to_be_bytes()
        .iter()
        .map(|&byte| match byte {
            0x20..=0x7e => char::from(byte),
            _ => '?',
        })
        .collect()
}

/// A 16.16 fixed-point number as the shortest decimal that names it:
/// `-9.4`, not `-9.399993896484375`.
pub(crate) fn fixed_to_f64(value: Fixed) -> f64 {
    const ONE: f64 = 65536.0;

    let bits = f64::from(value.to_bits());
    let exact = bits / ONE;

    // Steps are 1/65536 apart, so 5 decimals always tell them apart
    (0..=5)
        .map(|decimals| {
            let scale = 10f64.powi(decimals);
            (exact * scale).round() / scale
        })
        .find(|rounded| (rounded * ONE).round() == bits)
        .unwrap_or(exact)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fixed_is_the_shortest_decimal() {
        let fixed = |value: f64| Fixed::from_f64(value);

        assert_eq!(fixed_to_f64(fixed(400.0)), 400.0);
        assert_eq!(fixed_to_f64(fixed(62.5)), 62.5);
        assert_eq!(fixed_to_f64(fixed(-9.4)), -9.4);
        assert_eq!(fixed_to_f64(fixed(0.1)), 0.1);
        assert_eq!(fixed_to_f64(Fixed::from_bits(1)), 0.00002);
        assert_eq!(fixed_to_f64(Fixed::from_bits(i32::MIN)), -32768.0);
    }

    #[test]
    fn tags_keep_spaces_and_lose_control_bytes() {
        assert_eq!(tag_string(Tag::new(b"cvt ")), "cvt ");
        assert_eq!(tag_string(Tag::new(&[b'a', 0, 0x7f, 0xff])), "a???");
    }
}
