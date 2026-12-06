# /// script
# requires-python = ">=3.11"
# dependencies = ["fonttools==4.60.1", "brotli==1.1.0"]
# ///
"""Write the test fonts of fontex-core, next to this script.

    uv run core/tests/fixtures/make.py

Each is a few glyphs of boxes, a kilobyte or two, built from nothing
but this file, so the repo carries no third-party font. The values
set here are the ones `tests/fixtures.rs` and `tests/core/` expect:
change both together.

| File             | What                                          |
| ---------------- | --------------------------------------------- |
| `variable.ttf`   | TrueType, `wght` and hidden `opsz` axes, a    |
|                  | named `ss01` and `cv01`, typographic names    |
| `variable.woff`  | The same, zlib-packed                         |
| `variable.woff2` | The same, Brotli-packed, `glyf` transformed   |
| `static.otf`     | CFF outlines, no `OS/2` extras, Mac-era names |
| `collection.ttc` | Both of the above: face 0 TTF, face 1 OTF     |
"""

from pathlib import Path

from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.t2CharStringPen import T2CharStringPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTCollection, TTFont

HERE = Path(__file__).parent

# Seconds since 1904, fixed so the files are the same on every run
TIMESTAMP = 3_850_000_000

GLYPHS = [".notdef", "space", "A", "V", "a", "a.alt", "b", "c"]
CMAP = {0x20: "space", 0x41: "A", 0x56: "V", 0x61: "a", 0x62: "b",
        0x63: "c", 0x3A9: "A"}
ADVANCE = 600

FEATURES = """
languagesystem DFLT dflt;
languagesystem latn dflt;

feature ss01 {
    featureNames { name "Boxy a"; };
    sub a by a.alt;
} ss01;

feature cv01 {
    cvParameters {
        FeatUILabelNameID { name "Alternate a"; };
        FeatUITooltipTextNameID { name "The a, as a box"; };
        Character 0x61;
    };
    sub a by a.alt;
} cv01;

# Unregistered, and in both tables
feature XTRA {
    sub b by c;
    pos A V -40;
} XTRA;

feature kern {
    pos A V -80;
} kern;
"""


def box(pen, width: int, height: int):
    """Draw a rectangle from the origin; every glyph is one."""
    pen.moveTo((50, 0))
    pen.lineTo((50, height))
    pen.lineTo((width, height))
    pen.lineTo((width, 0))
    pen.closePath()


def heights() -> dict[str, int]:
    return {name: 0 if name == "space" else 500 + 20 * index
            for index, name in enumerate(GLYPHS)}


def start(is_ttf: bool, bold: bool = False) -> FontBuilder:
    """The tables both fonts share."""
    builder = FontBuilder(unitsPerEm=1000, isTTF=is_ttf)
    builder.setupGlyphOrder(GLYPHS)
    builder.setupCharacterMap(CMAP)
    builder.updateHead(created=TIMESTAMP, modified=TIMESTAMP,
                       fontRevision=1.5, macStyle=int(bold))

    return builder


def finish(builder: FontBuilder, path: Path) -> TTFont:
    font = builder.font
    font.recalcTimestamp = False
    font.save(path)

    return font


def variable_ttf() -> TTFont:
    builder = start(is_ttf=True)

    glyphs = {}
    for name, height in heights().items():
        pen = TTGlyphPen(None)
        if height:
            box(pen, 500, height)
        glyphs[name] = pen.glyph()

    builder.setupGlyf(glyphs)
    builder.setupHorizontalMetrics({name: (ADVANCE, 50) for name in GLYPHS})
    builder.setupHorizontalHeader(ascent=800, descent=-200, lineGap=30)

    builder.setupNameTable({
        "copyright": "Copyright 2026 The Fontex Authors",
        "familyName": "Fontex Test Thin",
        "styleName": "Regular",
        "fullName": "Fontex Test Thin",
        "psName": "FontexTest-Thin",
        "version": "Version 1.500",
        "manufacturer": "Fontex",
        "designer": "A Script",
        "description": "Boxes, for tests.",
        "vendorURL": "https://example.com/vendor",
        "designerURL": "https://example.com/designer",
        "licenseDescription": "Licensed with the repository.",
        "licenseInfoURL": "https://example.com/license",
        "typographicFamily": "Fontex Test",
        "typographicSubfamily": "Thin",
        "sampleText": "Aa Vb c",
    })

    # USE_TYPO_METRICS, so the line metrics are the typo ones
    builder.setupOS2(
        version=4, fsSelection=0x00C0, achVendID="FNTX",
        sTypoAscender=750, sTypoDescender=-250, sTypoLineGap=100,
        usWinAscent=900, usWinDescent=300,
        sxHeight=520, sCapHeight=700,
        usWeightClass=100, usWidthClass=5, xAvgCharWidth=ADVANCE,
        yStrikeoutPosition=260, yStrikeoutSize=50,
    )
    builder.setupPost(italicAngle=-9.4, underlinePosition=-75,
                      underlineThickness=50, isFixedPitch=1)

    builder.setupFvar(
        axes=[
            ("wght", 100, 100, 900, "Weight"),
            ("opsz", 8, 14, 144, "Optical Size"),
        ],
        instances=[
            {"stylename": "Thin", "location": {"wght": 100, "opsz": 14}},
            {"stylename": "Black Display",
             "location": {"wght": 900, "opsz": 62.5}},
        ],
    )
    builder.font["fvar"].axes[1].flags = 0x0001  # hidden

    addOpenTypeFeaturesFromString(builder.font, FEATURES)

    return finish(builder, HERE / "variable.ttf")


def static_otf() -> TTFont:
    builder = start(is_ttf=False, bold=True)

    charstrings = {}
    for name, height in heights().items():
        pen = T2CharStringPen(ADVANCE, None)
        if height:
            box(pen, 500, height)
        charstrings[name] = pen.getCharString()

    builder.setupCFF("FontexTestCFF-Bold", {"FullName": "Fontex Test CFF"},
                     charstrings, {})
    builder.setupHorizontalMetrics({name: (ADVANCE, 50) for name in GLYPHS})
    builder.setupHorizontalHeader(ascent=820, descent=-180, lineGap=0)

    # Legacy names only: no IDs 16 and 17 to prefer
    builder.setupNameTable({
        "familyName": "Fontex Test CFF",
        "styleName": "Bold",
        "psName": "FontexTestCFF-Bold",
    })

    # Version 1: no x-height, cap height or USE_TYPO_METRICS
    builder.setupOS2(
        version=1, fsSelection=0x0020,
        sTypoAscender=700, sTypoDescender=-300, sTypoLineGap=200,
        usWinAscent=950, usWinDescent=250,
        usWeightClass=700, usWidthClass=3,
    )
    builder.setupPost(italicAngle=0, isFixedPitch=0)

    return finish(builder, HERE / "static.otf")


def main():
    variable = variable_ttf()
    static = static_otf()

    for flavor in ("woff", "woff2"):
        packed = TTFont(HERE / "variable.ttf", recalcTimestamp=False)
        packed.flavor = flavor
        packed.save(HERE / f"variable.{flavor}")

    collection = TTCollection()
    collection.fonts = [variable, static]
    collection.save(HERE / "collection.ttc")

    for path in sorted(HERE.glob("*.[otw]*")):
        print(f"{path.name}: {path.stat().st_size} bytes")


if __name__ == "__main__":
    main()
