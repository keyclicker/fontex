//! Variation axes and named instances, from `fvar`.

use skrifa::FontRef;
use skrifa::raw::tables::fvar::Fvar;
use skrifa::raw::{ReadError, TableProvider};

use crate::model::{Axis, NamedInstance};
use crate::names;
use crate::tables::{Warnings, fixed_to_f64, tag_string};

/// `fvar` axis flag: don't show the axis in a user interface.
const HIDDEN_AXIS: u16 = 0x0001;

/// Read the axes and named instances; both empty for a static font.
pub(crate) fn read(
    font: &FontRef,
    warnings: &mut Warnings,
) -> (Vec<Axis>, Vec<NamedInstance>) {
    let Some(fvar) = warnings.optional("fvar", font.fvar()) else {
        return Default::default();
    };

    let axes = warnings.optional("fvar", read_axes(font, &fvar));
    let instances = warnings.optional("fvar", read_instances(font, &fvar));

    (axes.unwrap_or_default(), instances.unwrap_or_default())
}

fn read_axes(font: &FontRef, fvar: &Fvar) -> Result<Vec<Axis>, ReadError> {
    let axes = fvar.axes()?.iter().map(|axis| Axis {
        tag: tag_string(axis.axis_tag()),
        name: names::string(font, axis.axis_name_id()),
        min: fixed_to_f64(axis.min_value()),
        default: fixed_to_f64(axis.default_value()),
        max: fixed_to_f64(axis.max_value()),
        hidden: axis.flags() & HIDDEN_AXIS != 0,
    });

    Ok(axes.collect())
}

fn read_instances(
    font: &FontRef,
    fvar: &Fvar,
) -> Result<Vec<NamedInstance>, ReadError> {
    let instances = fvar.instances()?.iter().map(|instance| {
        let instance = instance?;

        let name = |id| names::string(font, id);
        let coordinates = instance.coordinates.iter();

        Ok(NamedInstance {
            name: name(instance.subfamily_name_id),
            postscript_name: instance.post_script_name_id.and_then(name),
            coordinates: coordinates.map(|c| fixed_to_f64(c.get())).collect(),
        })
    });

    instances.collect()
}
