//! The fonts installed on this computer, for the UI's system source
//! (`src/catalog/native-fonts.ts`).
//!
//! `fontdb` knows where a system keeps its fonts; `fontex_core` reads
//! them. The page never names a file of its own: it can only ask for
//! one that a listing named.

use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use fontdb::{Database, Source};
use fontex_core::{Axis, FontInfo, read_font};
use serde::Serialize;
use tauri::ipc::Response;
use tauri::{State, command};

/// One style of an installed font: a face of a file, or one named
/// instance of a variable face.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledFont {
    family: String,

    /// Style name, e.g. `Bold Italic`.
    style: String,

    /// Unique among the installed styles, e.g. `DejaVuSans-Bold`.
    postscript_name: String,

    file: PathBuf,

    /// Index of the face in its file: above 0 only in a collection.
    face: u32,

    /// Variation axes of the face; empty for a static one.
    axes: Vec<Axis>,
}

/// The font files the page was told of: the only ones it may read.
#[derive(Default)]
pub struct Listed(Mutex<HashSet<PathBuf>>);

impl Listed {
    /// Read a listed file.
    fn read(&self, file: &Path) -> Result<Vec<u8>, String> {
        if !self.0.lock().unwrap().contains(file) {
            return Err(format!("Not an installed font: {}", file.display()));
        }

        std::fs::read(file).map_err(|error| error.to_string())
    }
}

/// List every style of every installed font.
#[command(async)]
pub fn list_fonts(listed: State<Listed>) -> Vec<InstalledFont> {
    let fonts = installed_fonts();

    let files = fonts.iter().map(|font| font.file.clone()).collect();
    *listed.0.lock().unwrap() = files;

    fonts
}

/// The bytes of a listed font file.
#[command(async)]
pub fn font_file(
    file: PathBuf,
    listed: State<Listed>,
) -> Result<Response, String> {
    listed.read(&file).map(Response::new)
}

/// Describe one face of a listed font file.
#[command(async)]
pub fn font_info(
    file: PathBuf,
    face: u32,
    listed: State<Listed>,
) -> Result<FontInfo, String> {
    let bytes = listed.read(&file)?;

    read_font(&bytes, face).map_err(|error| error.to_string())
}

/// Read the styles of every installed font.
fn installed_fonts() -> Vec<InstalledFont> {
    let mut database = Database::new();
    database.load_system_fonts();

    database
        .faces()
        .filter_map(|face| {
            let (Source::File(file) | Source::SharedFile(file, _)) =
                &face.source
            else {
                return None;
            };

            let info = database
                .with_face_data(face.id, |bytes, index| {
                    read_font(bytes, index).ok()
                })
                .flatten()?;

            Some(styles(file, face.index, info))
        })
        .flatten()
        .collect()
}

/// The styles of one face: its named instances if it varies, itself
/// if it doesn't.
fn styles(file: &Path, face: u32, info: FontInfo) -> Vec<InstalledFont> {
    let FontInfo {
        names,
        axes,
        instances,
        ..
    } = info;

    // macOS keeps the fonts of its own interface under a leading dot
    let Some(family) = names.family.filter(|name| !name.starts_with('.'))
    else {
        return Vec::new();
    };

    let style = |style: Option<String>, postscript_name: Option<String>| {
        InstalledFont {
            family: family.clone(),
            style: style.unwrap_or_default(),
            postscript_name: postscript_name.unwrap_or_default(),
            file: file.to_owned(),
            face,
            axes: axes.clone(),
        }
    };

    if instances.is_empty() {
        return vec![style(names.style, names.postscript_name)];
    }

    instances
        .into_iter()
        .map(|instance| style(instance.name, instance.postscript_name))
        .collect()
}
