//! Print a font's description as JSON.
//!
//! ```sh
//! cargo run --example dump -- Inter.woff2        # face 0
//! cargo run --example dump -- Fonts.ttc 2        # third face
//! ```

use std::process::ExitCode;

fn main() -> ExitCode {
    let mut args = std::env::args().skip(1);

    let Some(path) = args.next() else {
        eprintln!("usage: dump <font file> [face]");
        return ExitCode::FAILURE;
    };
    let face = args.next().and_then(|face| face.parse().ok()).unwrap_or(0);

    let bytes = match std::fs::read(&path) {
        Ok(bytes) => bytes,
        Err(error) => {
            eprintln!("{path}: {error}");
            return ExitCode::FAILURE;
        }
    };

    match fontex_core::read_font(&bytes, face) {
        Ok(info) => {
            let json = serde_json::to_string_pretty(&info);
            println!("{}", json.expect("plain data serializes"));
            ExitCode::SUCCESS
        }
        Err(error) => {
            eprintln!("{path}: {error}");
            ExitCode::FAILURE
        }
    }
}
