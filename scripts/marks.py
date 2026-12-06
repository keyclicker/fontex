# /// script
# requires-python = ">=3.11"
# dependencies = ["fonttools[woff]==4.60.1"]
# ///
"""
Write the two mark fonts the app ends every font stack with, so text
in a family's font is never drawn in another font:

- `pending.woff2`, Fontex Pending: a blank glyph for every character,
  as wide as an average letter. It holds the place of characters whose
  font is still on its way.
- `missing.woff2`, Fontex Missing: a faint dashed box for every
  character, like the character grid's. It shows a character the font
  doesn't have.

    uv run scripts/marks.py

One `cmap` format 13 subtable maps every code point onto one glyph, so
each file is a few hundred bytes.
"""

from pathlib import Path

from fontTools.colorLib.builder import buildCOLR, buildCPAL
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib.tables._c_m_a_p import CmapSubtable
from fontTools.misc.timeTools import timestampFromString
from fontTools.ttLib.tables.otTables import PaintFormat

OUTPUT = Path(__file__).parent.parent / "src" / "catalog" / "marks"

UPM = 1000
ASCENT = 800
DESCENT = 200

# A letter's room: what a placeholder line takes per character
ADVANCE = 550
SPACE = 250

# The box: as the character grid draws it, 0.45em by 0.7em, dashed
BOX = (50, 0, 500, 700)
STROKE = 30
DASH = 70
GAP = 45

# Faint, in the text's own colour
BOX_ALPHA = 0.45

# `head` dates, in seconds since 1904: 2026-12-06
EPOCH = timestampFromString("Sun Dec  6 00:00:00 2026")

# Characters that draw nothing: Unicode's Default_Ignorable_Code_Point
IGNORABLE = [
    (0x00AD, 0x00AD), (0x034F, 0x034F), (0x061C, 0x061C),
    (0x115F, 0x1160), (0x17B4, 0x17B5), (0x180B, 0x180F),
    (0x200B, 0x200F), (0x202A, 0x202E), (0x2060, 0x206F),
    (0x3164, 0x3164), (0xFE00, 0xFE0F), (0xFEFF, 0xFEFF),
    (0xFFA0, 0xFFA0), (0xFFF0, 0xFFF8), (0x1BCA0, 0x1BCA3),
    (0x1D173, 0x1D17A), (0xE0000, 0xE0FFF),
]

# Spaces: as wide as a space, never a box
SPACES = [(0x0020, 0x0020), (0x00A0, 0x00A0), (0x2000, 0x200A),
          (0x202F, 0x202F), (0x205F, 0x205F), (0x3000, 0x3000)]


def dashes(pen: TTGlyphPen) -> None:
    """Draw the box's outline as dashes, clockwise rectangles."""
    left, bottom, right, top = BOX

    def rect(x0: float, y0: float, x1: float, y1: float) -> None:
        pen.moveTo((x0, y0))
        pen.lineTo((x0, y1))
        pen.lineTo((x1, y1))
        pen.lineTo((x1, y0))
        pen.closePath()

    def run(start: float, end: float):
        """Dash spans along one side, a dash at each end."""
        length = end - start
        count = max(1, round((length + GAP) / (DASH + GAP)))
        dash = (length - (count - 1) * GAP) / count

        for i in range(count):
            at = start + i * (dash + GAP)
            yield round(at), round(at + dash)

    for x0, x1 in run(left, right):
        rect(x0, bottom, x1, bottom + STROKE)
        rect(x0, top - STROKE, x1, top)

    for y0, y1 in run(bottom + STROKE + GAP, top - STROKE - GAP):
        rect(left, y0, left + STROKE, y1)
        rect(right - STROKE, y0, right, y1)


def mapping(glyph: str) -> dict[int, str]:
    """Every code point but the surrogates onto `glyph`, spaces and
    ignorables onto theirs."""
    cmap = {cp: glyph for cp in range(0x21, 0xD800)}
    cmap.update((cp, glyph) for cp in range(0xE000, 0x110000))

    for first, last in SPACES:
        cmap.update((cp, "space") for cp in range(first, last + 1))

    for first, last in IGNORABLE:
        cmap.update((cp, "ignorable") for cp in range(first, last + 1))

    return cmap


def build(family: str, glyph: str, draw) -> FontBuilder:
    """A font of four glyphs: `.notdef`, space, ignorable and `glyph`."""
    order = [".notdef", "space", "ignorable", glyph]

    fb = FontBuilder(UPM, isTTF=True)
    fb.setupGlyphOrder(order)

    glyphs = {}
    for name in order:
        pen = TTGlyphPen(None)
        if name == glyph and draw:
            draw(pen)

        # Never shown, every character is mapped; an empty `glyf`
        # table makes browsers reject the file
        if name == ".notdef":
            dashes(pen)
        glyphs[name] = pen.glyph()

    fb.setupGlyf(glyphs)
    fb.setupHorizontalMetrics({
        ".notdef": (ADVANCE, 0),
        "space": (SPACE, 0),
        "ignorable": (0, 0),
        glyph: (ADVANCE, BOX[0] if draw else 0),
    })
    # Format 13: ranges of code points onto one glyph each
    subtable = CmapSubtable.newSubtable(13)
    subtable.platformID, subtable.platEncID, subtable.language = 3, 10, 0
    subtable.cmap = mapping(glyph)
    fb.setupCharacterMap({})
    fb.font["cmap"].tables = [subtable]

    fb.setupHorizontalHeader(ascent=ASCENT, descent=-DESCENT)
    fb.setupOS2(
        sTypoAscender=ASCENT,
        sTypoDescender=-DESCENT,
        sTypoLineGap=0,
        usWinAscent=ASCENT,
        usWinDescent=DESCENT,
        version=4,
        fsSelection=0x40 | 0x80,  # REGULAR, USE_TYPO_METRICS
    )
    fb.setupNameTable({"familyName": family, "styleName": "Regular"})
    fb.setupPost()

    # The same bytes on every run: no build time in `head`
    fb.font.recalcTimestamp = False
    fb.font["head"].created = fb.font["head"].modified = EPOCH

    return fb


def main() -> None:
    OUTPUT.mkdir(parents=True, exist_ok=True)

    pending = build("Fontex Pending", "blank", None)

    missing = build("Fontex Missing", "box", dashes)
    missing.font["CPAL"] = buildCPAL([[(0, 0, 0, 1)]])
    missing.font["COLR"] = buildCOLR(
        {
            "box": {
                "Format": PaintFormat.PaintGlyph,
                "Glyph": "box",
                "Paint": {
                    "Format": PaintFormat.PaintSolid,
                    "PaletteIndex": 0xFFFF,
                    "Alpha": BOX_ALPHA,
                },
            }
        },
        version=1,
    )

    for name, fb in (("pending", pending), ("missing", missing)):
        fb.font.flavor = "woff2"
        path = OUTPUT / f"{name}.woff2"
        fb.save(path)
        print(f"{path.relative_to(OUTPUT.parent.parent.parent)}: "
              f"{path.stat().st_size} bytes")


if __name__ == "__main__":
    main()
