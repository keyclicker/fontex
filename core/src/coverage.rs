//! Character coverage: the code points the `cmap` table maps.

use skrifa::{FontRef, GlyphId, MetadataProvider};

use crate::model::Coverage;

/// Read every code point `font` has a glyph for, as ranges.
pub(crate) fn read(font: &FontRef) -> Coverage {
    let mapped = font
        .charmap()
        .mappings()
        .filter(|&(_, glyph)| glyph != GlyphId::NOTDEF)
        .map(|(code_point, _)| code_point);

    from_code_points(mapped)
}

/// Fold code points into inclusive ranges. They mostly come sorted;
/// a damaged `cmap` may yield them in any order, or twice.
fn from_code_points(code_points: impl Iterator<Item = u32>) -> Coverage {
    // Runs in arrival order
    let mut runs: Vec<(u32, u32)> = Vec::new();

    for code_point in code_points {
        match runs.last_mut() {
            Some((_, last)) if last.checked_add(1) == Some(code_point) => {
                *last = code_point;
            }
            _ => runs.push((code_point, code_point)),
        }
    }

    // Sorted, with overlapping and touching runs merged
    runs.sort_unstable();
    let mut ranges: Vec<(u32, u32)> = Vec::with_capacity(runs.len());

    for (first, last) in runs {
        match ranges.last_mut() {
            Some((_, end)) if first <= end.saturating_add(1) => {
                *end = last.max(*end);
            }
            _ => ranges.push((first, last)),
        }
    }

    let count = ranges.iter().map(|(first, last)| last - first + 1).sum();

    Coverage { count, ranges }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ranges(code_points: &[u32]) -> Vec<(u32, u32)> {
        from_code_points(code_points.iter().copied()).ranges
    }

    #[test]
    fn consecutive_code_points_fold_into_a_range() {
        assert_eq!(ranges(&[65, 66, 67, 97]), [(65, 67), (97, 97)]);
        assert_eq!(ranges(&[]), []);
    }

    #[test]
    fn unsorted_and_repeated_code_points_still_merge() {
        assert_eq!(ranges(&[70, 65, 66, 66, 67, 68, 69]), [(65, 70)]);
        assert_eq!(ranges(&[10, 11, 5, 6, 7, 8, 9]), [(5, 11)]);
    }

    #[test]
    fn counts_each_code_point_once() {
        let coverage = from_code_points([65, 66, 65, 0x10ffff].into_iter());

        assert_eq!(coverage.count, 3);
    }
}
