//! Font-wide measurements, from `head`, `hhea`, `maxp`, `OS/2` and
//! `post`.

use skrifa::FontRef;
use skrifa::raw::TableProvider;
use skrifa::raw::tables::head::Head;
use skrifa::raw::tables::os2::{Os2, SelectionFlags};

use crate::model::{BoundingBox, LineMetrics, LineSource, Metrics, Stroke};
use crate::tables::{Warnings, fixed_to_f64};

/// Read the metrics of `font`, at its default location.
pub(crate) fn read(
    font: &FontRef,
    head: &Head,
    warnings: &mut Warnings,
) -> Metrics {
    let hhea = warnings.optional("hhea", font.hhea());
    let maxp = warnings.optional("maxp", font.maxp());
    let os2 = warnings.optional("OS/2", font.os2());
    let post = warnings.optional("post", font.post());

    let hhea_line = hhea.as_ref().map(|hhea| LineMetrics {
        ascender: hhea.ascender().to_i16().into(),
        descender: hhea.descender().to_i16().into(),
        line_gap: hhea.line_gap().to_i16().into(),
    });

    let typo_line = os2.as_ref().map(|os2| LineMetrics {
        ascender: os2.s_typo_ascender().into(),
        descender: os2.s_typo_descender().into(),
        line_gap: os2.s_typo_line_gap().into(),
    });

    let win_line = os2.as_ref().map(|os2| LineMetrics {
        ascender: os2.us_win_ascent().into(),
        descender: -i32::from(os2.us_win_descent()),
        line_gap: 0,
    });

    let use_typo_metrics = os2.as_ref().is_some_and(uses_typo_metrics);

    let line_source = pick_line_source(
        hhea_line.as_ref(),
        typo_line.as_ref(),
        win_line.as_ref(),
        use_typo_metrics,
    );

    let line = match line_source {
        Some(LineSource::Hhea) => hhea_line.clone(),
        Some(LineSource::Typo) => typo_line.clone(),
        Some(LineSource::Win) => win_line.clone(),
        None => None,
    };

    Metrics {
        units_per_em: head.units_per_em(),
        glyph_count: maxp.map_or(0, |maxp| maxp.num_glyphs().into()),

        line,
        line_source,
        hhea: hhea_line,
        typo: typo_line,
        win: win_line,
        use_typo_metrics,

        x_height: os2.as_ref().and_then(Os2::sx_height),
        cap_height: os2.as_ref().and_then(Os2::s_cap_height),
        italic_angle: post
            .as_ref()
            .map(|post| fixed_to_f64(post.italic_angle())),

        underline: post.as_ref().map(|post| Stroke {
            position: post.underline_position().to_i16(),
            thickness: post.underline_thickness().to_i16(),
        }),
        strikeout: os2.as_ref().map(|os2| Stroke {
            position: os2.y_strikeout_position(),
            thickness: os2.y_strikeout_size(),
        }),

        avg_char_width: os2.as_ref().map(Os2::x_avg_char_width),
        max_advance_width: hhea.map(|hhea| hhea.advance_width_max().to_u16()),
        weight_class: os2.as_ref().map(Os2::us_weight_class),
        width_class: os2.as_ref().map(Os2::us_width_class),
        fixed_pitch: post.is_some_and(|post| post.is_fixed_pitch() != 0),

        bounding_box: BoundingBox {
            x_min: head.x_min(),
            y_min: head.y_min(),
            x_max: head.x_max(),
            y_max: head.y_max(),
        },
    }
}

/// `OS/2` `fsSelection` bit 7. It means something from version 4 on.
fn uses_typo_metrics(os2: &Os2) -> bool {
    os2.version() >= 4
        && os2
            .fs_selection()
            .contains(SelectionFlags::USE_TYPO_METRICS)
}

/// Pick the line metrics the way FreeType does: `typo` if the font
/// asks for it, else `hhea`, else whichever set is not all zero.
fn pick_line_source(
    hhea: Option<&LineMetrics>,
    typo: Option<&LineMetrics>,
    win: Option<&LineMetrics>,
    use_typo_metrics: bool,
) -> Option<LineSource> {
    let is_set = |line: Option<&LineMetrics>| {
        line.is_some_and(|line| line.ascender != 0 || line.descender != 0)
    };

    if use_typo_metrics && typo.is_some() {
        Some(LineSource::Typo)
    } else if is_set(hhea) {
        Some(LineSource::Hhea)
    } else if is_set(typo) {
        Some(LineSource::Typo)
    } else if win.is_some() {
        Some(LineSource::Win)
    } else {
        hhea.map(|_| LineSource::Hhea)
    }
}
