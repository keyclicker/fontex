# /// script
# requires-python = ">=3.11"
# dependencies = ["fonttools==4.60.1", "uharfbuzz==0.51.4"]
# ///
"""
Write `src/shell/wordmark.json`: the word `fontex` set in Jost Medium,
as one SVG path. The app draws the outlines, so it never loads Jost.

    uv run scripts/wordmark.py

Jost (Owen Earl, OFL) comes from the `google/fonts` commit pinned
below and is checked against its hash. HarfBuzz shapes the word at
`wght` 500 with the features a browser applies by default, kerning
included, so the outlines match the word set in the font.
"""

import hashlib
import io
import json
import urllib.request
from pathlib import Path

import uharfbuzz as hb
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

WORD = "fontex"
WEIGHT = 500

FONT_URL = (
    "https://raw.githubusercontent.com/google/fonts/"
    "2aa2768a1ab6a957bc7a6623038282a862777038/ofl/jost/Jost%5Bwght%5D.ttf"
)
FONT_SHA256 = "6343b70971000b04c5d401c96ae08ce371086135e999d5e1e1413039c0213076"

OUTPUT = Path(__file__).parent.parent / "src" / "shell" / "wordmark.json"


def fetch_font() -> bytes:
    """Download the pinned Jost and check it is the expected file."""
    with urllib.request.urlopen(FONT_URL) as response:
        data = response.read()

    digest = hashlib.sha256(data).hexdigest()
    if digest != FONT_SHA256:
        raise SystemExit(f"Jost changed: sha256 {digest}")

    return data


def shape(data: bytes) -> tuple[hb.Font, list[tuple[int, int]]]:
    """Shape the word: each glyph's id and pen position, in font units."""
    font = hb.Font(hb.Face(data))
    font.set_variations({"wght": WEIGHT})

    buffer = hb.Buffer()
    buffer.add_str(WORD)
    buffer.guess_segment_properties()
    hb.shape(font, buffer)

    placed = []
    x = 0

    for info, pos in zip(buffer.glyph_infos, buffer.glyph_positions):
        placed.append((info.codepoint, x + pos.x_offset))
        x += pos.x_advance

    return font, placed


def draw(font: hb.Font, placed: list[tuple[int, int]], pen) -> None:
    """Draw the placed glyphs into `pen`, y pointing down as in SVG."""
    for glyph, x in placed:
        font.draw_glyph_with_pen(glyph, TransformPen(pen, (1, 0, 0, -1, x, 0)))


def main() -> None:
    data = fetch_font()
    font, placed = shape(data)

    bounds = BoundsPen(None)
    draw(font, placed, bounds)
    left, top, right, _ = (round(v) for v in bounds.bounds)

    # Whole font units: a point moves by a hundredth of a pixel at most
    path = SVGPathPen(None, ntos=lambda v: str(round(v)))
    draw(font, placed, path)

    version = TTFont(io.BytesIO(data))["name"].getDebugName(5)

    wordmark = {
        "source": f"Jost {version}, wght {WEIGHT}, {FONT_URL}",
        "word": WORD,
        # From the ink's top to the baseline, in font units, with no side
        # bearings: the round letters' overshoot draws below the box
        "viewBox": f"{left} {top} {right - left} {-top}",
        "d": path.getCommands(),
    }

    OUTPUT.write_text(json.dumps(wordmark, indent=2) + "\n")
    print(f"{OUTPUT}: {len(wordmark['d'])} bytes of path")


if __name__ == "__main__":
    main()
