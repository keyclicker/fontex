//! The desktop app: a native window around the same UI the web page
//! serves. The page runs in the system's own web view and reaches the
//! system through the commands registered here, nothing else.

// No console window beside the app on Windows
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod fonts;
mod window;

use tauri::generate_handler;
use tauri_plugin_window_state::StateFlags;

fn main() {
    // All but whether it shows: `window` decides when it does
    let remembered = StateFlags::SIZE
        | StateFlags::POSITION
        | StateFlags::MAXIMIZED
        | StateFlags::FULLSCREEN;

    tauri::Builder::default()
        // First, so a second instance quits before it does anything
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            window::focus(app);
        }))
        .plugin(
            tauri_plugin_window_state::Builder::new()
                .with_state_flags(remembered)
                .build(),
        )
        .manage(fonts::Listed::default())
        .invoke_handler(generate_handler![
            fonts::list_fonts,
            fonts::font_file,
            fonts::font_info,
            window::dress_window,
        ])
        .setup(|app| Ok(window::open(app)?))
        .run(tauri::generate_context!())
        .expect("the app starts");
}
