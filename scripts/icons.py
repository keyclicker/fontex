# /// script
# requires-python = ">=3.11"
# dependencies = ["pillow==12.1.0", "resvg-py==0.2.6"]
# ///
"""
Draw the desktop app's icons from `desktop/icons/icon.svg`, the
two-layer mark of the favicon on a rounded tile:

- `icon.icns` for macOS: the tile stands inside a margin, as Apple's
  icon grid has it, or it would look larger than its neighbours.
- `icon.ico` for Windows and `icon.png` for Linux: the tile fills the
  icon.

    uv run scripts/icons.py
"""

from io import BytesIO
from pathlib import Path

import resvg_py
from PIL import Image

ICONS = Path(__file__).parent.parent / "desktop" / "icons"
SOURCE = ICONS / "icon.svg"

CANVAS = 1024

# Apple's grid: a tile of 824 on a canvas of 1024
MACOS_TILE = 824

# The sizes Windows picks from, and the one Linux scales from
WINDOWS_SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256]
LINUX_SIZE = 512


def tile(size: int) -> Image.Image:
    """The tile, `size` pixels wide."""
    png = resvg_py.svg_to_bytes(
        svg_path=str(SOURCE), width=size, height=size
    )

    return Image.open(BytesIO(bytes(png))).convert("RGBA")


def macos_icon() -> Image.Image:
    """The tile in the middle of a clear canvas."""
    icon = Image.new("RGBA", (CANVAS, CANVAS))
    margin = (CANVAS - MACOS_TILE) // 2

    icon.paste(tile(MACOS_TILE), (margin, margin))

    return icon


def main() -> None:
    macos_icon().save(ICONS / "icon.icns")

    # Each size is drawn by itself: a small one stays sharp
    *smaller, largest = [tile(size) for size in WINDOWS_SIZES]
    largest.save(
        ICONS / "icon.ico",
        sizes=[(size, size) for size in WINDOWS_SIZES],
        append_images=smaller,
    )

    tile(LINUX_SIZE).save(ICONS / "icon.png", optimize=True)


main()
