//! Prepares what Tauri compiles in: the config, the icons, and a
//! permission for every command, which `capabilities/` grants.

use tauri_build::{AppManifest, Attributes};

/// Every command the page may be allowed to call.
const COMMANDS: &[&str] =
    &["list_fonts", "font_file", "font_info", "dress_window"];

fn main() {
    let manifest = AppManifest::new().commands(COMMANDS);
    let attributes = Attributes::new().app_manifest(manifest);

    tauri_build::try_build(attributes).expect("the config is sound");
}
