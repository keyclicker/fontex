//! The app's one window.

use tauri::webview::{Color, NewWindowResponse, PageLoadEvent};
use tauri::{
    App, AppHandle, Manager, Theme, Url, WebviewWindowBuilder, command,
};

const LABEL: &str = "main";

/// Open the window `tauri.conf.json` describes.
///
/// It shows once the page has loaded: the page has put its theme on
/// by then, so nothing flashes.
pub fn open(app: &App) -> tauri::Result<()> {
    let config = &app.config().app.windows[0];

    WebviewWindowBuilder::from_config(app, config)?
        .on_navigation(is_app)
        .on_new_window(|url, _features| {
            open_in_browser(&url);

            NewWindowResponse::Deny
        })
        .on_page_load(|window, page| {
            if matches!(page.event(), PageLoadEvent::Finished) {
                // A window that can't show has nobody to tell
                let _ = window.show();
            }
        })
        .build()?;

    Ok(())
}

/// Bring the window to the front.
pub fn focus(app: &AppHandle) {
    let Some(window) = app.get_webview_window(LABEL) else {
        return;
    };

    // Each is a wish: a window manager may refuse it
    let _ = window.unminimize();
    let _ = window.set_focus();
}

/// Match the window's frame to the page: its theme, and the colour
/// that shows before a paint and where a resize uncovers the window.
#[command]
pub fn dress_window(
    window: tauri::WebviewWindow,
    theme: Theme,
    colour: Color,
) -> tauri::Result<()> {
    window.set_theme(Some(theme))?;
    window.set_background_color(Some(colour))
}

/// Whether an address is the app's own. No other opens in the window.
fn is_app(url: &Url) -> bool {
    let is_dev = cfg!(debug_assertions) && url.host_str() == Some("localhost");

    // Windows has no custom schemes: the app is a host of its own there
    is_dev
        || url.scheme() == "tauri"
        || url.host_str() == Some("tauri.localhost")
}

/// Hand a web link, such as a font's licence, to the system's browser.
fn open_in_browser(url: &Url) {
    if matches!(url.scheme(), "http" | "https") {
        // Without a browser there is nothing to fall back on
        let _ = open::that_detached(url.as_str());
    }
}
