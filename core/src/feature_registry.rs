//! The registered OpenType features: what each tag is called, what it
//! does in one line, and whether a browser applies it unasked.
//!
//! Descriptions are ours, written for someone curious about type, not
//! for a font engineer. Defaults follow HarfBuzz, the shaping engine
//! of Chrome and Firefox, and the CSS defaults on top of it.

use crate::model::FeatureDefault::{self, Off, On, Shaper};

/// A registered feature's entry.
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct Registered {
    pub name: String,
    pub description: &'static str,
    pub default: FeatureDefault,
}

/// Look a tag up: the fixed list, then the numbered families `ss01` to
/// `ss20` and `cv01` to `cv99`.
pub(crate) fn lookup(tag: &str) -> Option<Registered> {
    if let Ok(index) = REGISTRY.binary_search_by_key(&tag, |entry| entry.tag) {
        let entry = &REGISTRY[index];

        return Some(Registered {
            name: entry.name.to_owned(),
            description: entry.description,
            default: entry.default,
        });
    }

    // Two letters, then exactly two digits
    let (family, digits) = tag.split_at_checked(2)?;
    let is_number =
        digits.len() == 2 && digits.bytes().all(|b| b.is_ascii_digit());
    let number: u8 = digits.parse().ok().filter(|_| is_number)?;

    match (family, number) {
        ("ss", 1..=20) => Some(Registered {
            name: format!("Stylistic Set {number}"),
            description: "A group of alternate glyphs the designer \
                          bundled to be switched on together.",
            default: Off,
        }),
        ("cv", 1..=99) => Some(Registered {
            name: format!("Character Variant {number}"),
            description: "An alternate shape for one character, or for \
                          a few that go together.",
            default: Off,
        }),
        _ => None,
    }
}

/// What to say about a tag that is not in the registry.
pub(crate) const UNREGISTERED: &str =
    "The font's own feature: not in the OpenType registry.";

struct Entry {
    tag: &'static str,
    default: FeatureDefault,
    name: &'static str,
    description: &'static str,
}

const fn entry(
    tag: &'static str,
    default: FeatureDefault,
    name: &'static str,
    description: &'static str,
) -> Entry {
    Entry {
        tag,
        default,
        name,
        description,
    }
}

/// Sorted by tag: [`lookup`] searches it by halves.
#[rustfmt::skip]
const REGISTRY: &[Entry] = &[
    entry("aalt", Off, "Access All Alternates",
        "Every alternate of a glyph in one list, for a glyph picker to offer."),
    entry("abvf", Shaper, "Above-base Forms",
        "Swaps a sign for the form that sits above the base letter, in Khmer and Indic scripts."),
    entry("abvm", On, "Above-base Mark Positioning",
        "Places marks above the base letter in Indic and Southeast Asian scripts."),
    entry("abvs", Shaper, "Above-base Substitutions",
        "Fuses a base letter and the mark above it into one ready-made glyph."),
    entry("afrc", Off, "Alternative Fractions",
        "Turns 1/2 into a stacked fraction with a horizontal bar."),
    entry("akhn", Shaper, "Akhand",
        "Forms the conjuncts an Indic script always uses, such as Devanagari ksha."),
    entry("apkn", Off, "Kerning for Alternate Proportional Widths",
        "Kerning for CJK glyphs set at their proportional widths."),
    entry("blwf", Shaper, "Below-base Forms",
        "Swaps a consonant for the form that hangs below the base letter, in Indic scripts."),
    entry("blwm", On, "Below-base Mark Positioning",
        "Places marks below the base letter in Indic and Southeast Asian scripts."),
    entry("blws", Shaper, "Below-base Substitutions",
        "Fuses a base letter and the mark below it into one ready-made glyph."),
    entry("c2pc", Off, "Petite Capitals From Capitals",
        "Turns capitals into petite caps, a size below small caps."),
    entry("c2sc", Off, "Small Capitals From Capitals",
        "Turns capitals into small caps."),
    entry("calt", On, "Contextual Alternates",
        "Swaps a glyph for one that fits its neighbours better: script joins, arrows made of -> and the like."),
    entry("case", Off, "Case-sensitive Forms",
        "Raises hyphens, brackets and other punctuation to sit level with capitals."),
    entry("ccmp", On, "Glyph Composition and Decomposition",
        "Splits or merges glyphs before anything else runs, so accents and marks can be handled."),
    entry("cfar", Shaper, "Conjunct Form After Ro",
        "Khmer: shapes a conjunct that follows the letter ro."),
    entry("chws", Off, "Contextual Half-width Spacing",
        "Closes the gap between neighbouring full-width CJK punctuation marks."),
    entry("cjct", Shaper, "Conjunct Forms",
        "Joins consonants into conjuncts, in Indic scripts."),
    entry("clig", On, "Contextual Ligatures",
        "Ligatures that form only in certain surroundings."),
    entry("cpct", Off, "Centered CJK Punctuation",
        "Centres CJK punctuation in its square instead of setting it to one side."),
    entry("cpsp", Off, "Capital Spacing",
        "Adds a little space between letters in all-caps text."),
    entry("cswh", Off, "Contextual Swash",
        "Swash forms that appear only where they have room, such as at the end of a word."),
    entry("curs", On, "Cursive Positioning",
        "Joins each letter's exit stroke to the next one's entry, as Nastaliq and other cursive styles need."),
    entry("dist", On, "Distances",
        "Spacing adjustments a script cannot do without; kerning that is never optional."),
    entry("dlig", Off, "Discretionary Ligatures",
        "Decorative ligatures such as ct and st, for occasional use."),
    entry("dnom", Off, "Denominators",
        "Turns figures into the small ones below a fraction bar."),
    entry("dtls", Off, "Dotless Forms",
        "Dotless i, j and the like, for maths accents to sit on."),
    entry("expt", Off, "Expert Forms",
        "Japanese: kanji variants from the expert typesetting sets."),
    entry("falt", Off, "Final Glyph on Line Alternates",
        "A different form for the last glyph of a line, to help justification."),
    entry("fin2", Shaper, "Terminal Forms #2",
        "Syriac: a special word-final form of the letter alaph."),
    entry("fin3", Shaper, "Terminal Forms #3",
        "Syriac: another word-final form of the letter alaph."),
    entry("fina", Shaper, "Terminal Forms",
        "The shape a letter takes at the end of a word, in joining scripts such as Arabic."),
    entry("flac", Off, "Flattened Accent Forms",
        "Shallower accents over capitals, so maths formulas stay compact."),
    entry("frac", Off, "Fractions",
        "Turns 1/2 into a diagonal fraction with small figures."),
    entry("fwid", Off, "Full Widths",
        "Sets glyphs on a full em, to line up with CJK characters."),
    entry("half", Shaper, "Half Forms",
        "The half form of a consonant that joins the next one, in Indic scripts."),
    entry("haln", Shaper, "Halant Forms",
        "Shows a consonant with a visible vowel-killer sign where no conjunct forms."),
    entry("halt", Off, "Alternate Half Widths",
        "Squeezes full-width CJK punctuation into half an em."),
    entry("hist", Off, "Historical Forms",
        "Old letter shapes, such as the long s."),
    entry("hkna", Off, "Horizontal Kana Alternates",
        "Kana drawn for horizontal lines."),
    entry("hlig", Off, "Historical Ligatures",
        "Ligatures from old printing, such as the long s joined to t."),
    entry("hngl", Off, "Hangul",
        "Korean: replaces hanja with hangul. Deprecated."),
    entry("hojo", Off, "Hojo Kanji Forms",
        "Kanji in the shapes of the JIS X 0212-1990 standard."),
    entry("hwid", Off, "Half Widths",
        "Sets glyphs on half an em."),
    entry("init", Shaper, "Initial Forms",
        "The shape a letter takes at the start of a word, in joining scripts such as Arabic."),
    entry("isol", Shaper, "Isolated Forms",
        "The shape a letter takes standing alone, in joining scripts such as Arabic."),
    entry("ital", Off, "Italics",
        "Switches to italic glyphs kept in the same font, mostly Latin inside a CJK font."),
    entry("jalt", Off, "Justification Alternates",
        "Wider or narrower forms of a letter that help fill a justified line."),
    entry("jp04", Off, "JIS2004 Forms",
        "Kanji in the shapes of the 2004 Japanese standard."),
    entry("jp78", Off, "JIS78 Forms",
        "Kanji in the shapes of the 1978 Japanese standard."),
    entry("jp83", Off, "JIS83 Forms",
        "Kanji in the shapes of the 1983 Japanese standard."),
    entry("jp90", Off, "JIS90 Forms",
        "Kanji in the shapes of the 1990 Japanese standard."),
    entry("kern", On, "Kerning",
        "Adjusts the space between particular pairs, such as AV and To."),
    entry("lfbd", Off, "Left Bounds",
        "Trims a glyph's left side so text aligns optically at the start of a line."),
    entry("liga", On, "Standard Ligatures",
        "Joins letters that would collide, such as fi and fl, into one glyph."),
    entry("ljmo", Shaper, "Leading Jamo Forms",
        "Korean: shapes the first consonant of a syllable built from separate jamo."),
    entry("lnum", Off, "Lining Figures",
        "Figures as tall as capitals, all on the baseline."),
    entry("locl", On, "Localized Forms",
        "Swaps in the shapes a language prefers; needs the text's language to be marked."),
    entry("ltra", Shaper, "Left-to-right Alternates",
        "Alternate glyphs for text running left to right."),
    entry("ltrm", Shaper, "Left-to-right Mirrored Forms",
        "Mirrors brackets and the like for text running left to right."),
    entry("mark", On, "Mark Positioning",
        "Places accents and other marks on their base letters."),
    entry("med2", Shaper, "Medial Forms #2",
        "Syriac: a special mid-word form of the letter alaph."),
    entry("medi", Shaper, "Medial Forms",
        "The shape a letter takes in the middle of a word, in joining scripts such as Arabic."),
    entry("mgrk", Off, "Mathematical Greek",
        "Greek letters redrawn as maths symbols."),
    entry("mkmk", On, "Mark-to-mark Positioning",
        "Stacks marks on top of other marks."),
    entry("mset", Shaper, "Mark Positioning via Substitution",
        "Arabic: older fonts place marks by swapping in pre-positioned ones."),
    entry("nalt", Off, "Alternate Annotation Forms",
        "Circled, boxed or bracketed figures and letters."),
    entry("nlck", Off, "NLC Kanji Forms",
        "Kanji in the shapes Japan's National Language Council set in 2000."),
    entry("nukt", Shaper, "Nukta Forms",
        "Fuses a consonant with the dot below it, in Indic scripts."),
    entry("numr", Off, "Numerators",
        "Turns figures into the small ones above a fraction bar."),
    entry("onum", Off, "Oldstyle Figures",
        "Figures with ascenders and descenders, which blend into lowercase text."),
    entry("opbd", Off, "Optical Bounds",
        "Lets glyphs hang a little into the margin, so the edge of a column looks straight."),
    entry("ordn", Off, "Ordinals",
        "Raises the letters after a figure, as in 1st or 2a."),
    entry("ornm", Off, "Ornaments",
        "Fleurons and other decorations, offered in place of the bullet."),
    entry("palt", Off, "Proportional Alternate Widths",
        "Refits full-width CJK glyphs to proportional widths."),
    entry("pcap", Off, "Petite Capitals",
        "Turns lowercase into petite caps, a size below small caps."),
    entry("pkna", Off, "Proportional Kana",
        "Kana on proportional widths instead of full squares."),
    entry("pnum", Off, "Proportional Figures",
        "Figures each as wide as they need, for running text."),
    entry("pref", Shaper, "Pre-base Forms",
        "The form of a consonant that moves before the base letter, in Indic and Khmer."),
    entry("pres", Shaper, "Pre-base Substitutions",
        "Fuses a base letter with what comes before it into one ready-made glyph."),
    entry("pstf", Shaper, "Post-base Forms",
        "The form of a consonant that follows the base letter, in Indic scripts."),
    entry("psts", Shaper, "Post-base Substitutions",
        "Fuses a base letter with what follows it into one ready-made glyph."),
    entry("pwid", Off, "Proportional Widths",
        "Refits fixed-width glyphs to proportional widths."),
    entry("qwid", Off, "Quarter Widths",
        "Sets glyphs on a quarter of an em."),
    entry("rand", On, "Randomize",
        "Picks one of several alternates at random, for a hand-made look."),
    entry("rclt", On, "Required Contextual Alternates",
        "Contextual swaps the script cannot be written without, mostly Arabic joins."),
    entry("rkrf", Shaper, "Rakar Forms",
        "Fuses a consonant with a following ra, in Indic scripts."),
    entry("rlig", On, "Required Ligatures",
        "Ligatures the script cannot be written without, such as Arabic lam-alef."),
    entry("rphf", Shaper, "Reph Form",
        "Turns a leading ra into the hook above the syllable, in Indic scripts."),
    entry("rtbd", Off, "Right Bounds",
        "Trims a glyph's right side so text aligns optically at the end of a line."),
    entry("rtla", Shaper, "Right-to-left Alternates",
        "Alternate glyphs for text running right to left."),
    entry("rtlm", Shaper, "Right-to-left Mirrored Forms",
        "Mirrors brackets and the like for text running right to left."),
    entry("ruby", Off, "Ruby Notation Forms",
        "Kana redrawn for the tiny reading aids set beside Japanese characters."),
    entry("rvrn", On, "Required Variation Alternates",
        "Swaps glyphs along a variable font's axes, such as a simpler dollar sign in heavy weights."),
    entry("salt", Off, "Stylistic Alternates",
        "The designer's alternate letterforms, as one loose collection."),
    entry("sinf", Off, "Scientific Inferiors",
        "Small figures below the baseline, as in H2O."),
    entry("size", Off, "Optical Size",
        "Not a switch: older fonts record here the point sizes they were drawn for."),
    entry("smcp", Off, "Small Capitals",
        "Turns lowercase into small caps."),
    entry("smpl", Off, "Simplified Forms",
        "Replaces traditional Chinese characters with their simplified forms."),
    entry("ssty", Off, "Math Script-style Alternates",
        "Sturdier glyphs for the small sizes of superscripts and subscripts in maths."),
    entry("stch", Shaper, "Stretching Glyph Decomposition",
        "Syriac: stretches a mark across the letters it abbreviates."),
    entry("subs", Off, "Subscript",
        "Small figures and letters set below the baseline."),
    entry("sups", Off, "Superscript",
        "Small figures and letters raised above the baseline, as for footnotes."),
    entry("swsh", Off, "Swash",
        "Flourished letterforms."),
    entry("titl", Off, "Titling",
        "Capitals redrawn for large sizes, with finer detail."),
    entry("tjmo", Shaper, "Trailing Jamo Forms",
        "Korean: shapes the final consonant of a syllable built from separate jamo."),
    entry("tnam", Off, "Traditional Name Forms",
        "Kanji in the traditional shapes used for Japanese personal names."),
    entry("tnum", Off, "Tabular Figures",
        "Figures of one shared width, so columns of numbers line up."),
    entry("trad", Off, "Traditional Forms",
        "Replaces simplified Chinese or Japanese characters with their traditional forms."),
    entry("twid", Off, "Third Widths",
        "Sets glyphs on a third of an em."),
    entry("unic", Off, "Unicase",
        "Mixes capital and lowercase shapes at one height."),
    entry("valt", Off, "Alternate Vertical Metrics",
        "Recentres glyphs for vertical lines."),
    entry("vapk", Off, "Kerning for Alternate Proportional Vertical Metrics",
        "Kerning for CJK glyphs set proportionally in vertical lines."),
    entry("vatu", Shaper, "Vattu Variants",
        "Fuses a consonant with the ra sign below it, in Indic scripts."),
    entry("vchw", Off, "Vertical Contextual Half-width Spacing",
        "Closes the gap between neighbouring CJK punctuation marks in vertical lines."),
    entry("vert", Shaper, "Vertical Alternates",
        "Swaps in glyphs made for vertical lines, such as turned brackets."),
    entry("vhal", Off, "Alternate Vertical Half Metrics",
        "Squeezes full-height CJK punctuation into half an em, in vertical lines."),
    entry("vjmo", Shaper, "Vowel Jamo Forms",
        "Korean: shapes the vowel of a syllable built from separate jamo."),
    entry("vkna", Off, "Vertical Kana Alternates",
        "Kana drawn for vertical lines."),
    entry("vkrn", Off, "Vertical Kerning",
        "Adjusts the space between particular pairs in vertical lines."),
    entry("vpal", Off, "Proportional Alternate Vertical Metrics",
        "Refits full-height CJK glyphs to proportional heights, in vertical lines."),
    entry("vrt2", Off, "Vertical Alternates and Rotation",
        "An older way to get glyphs for vertical lines; vert replaces it."),
    entry("vrtr", Off, "Vertical Alternates for Rotation",
        "Alternates for glyphs that are set sideways in vertical lines."),
    entry("zero", Off, "Slashed Zero",
        "A zero with a slash or a dot, so it is never taken for the letter O."),
];

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn registry_is_sorted_and_unique() {
        let sorted = REGISTRY.windows(2).all(|pair| pair[0].tag < pair[1].tag);

        assert!(sorted, "REGISTRY must be sorted by tag, without repeats");
    }

    #[test]
    fn entries_are_four_letter_tags_with_one_line_each() {
        for entry in REGISTRY {
            assert_eq!(entry.tag.len(), 4, "{}", entry.tag);
            assert!(!entry.name.is_empty(), "{}", entry.tag);
            assert!(entry.description.ends_with('.'), "{}", entry.tag);
            assert!(entry.description.len() <= 110, "{}", entry.tag);
            assert!(!entry.description.contains('\n'), "{}", entry.tag);
        }
    }

    #[test]
    fn looks_up_fixed_and_numbered_tags() {
        assert_eq!(lookup("kern").unwrap().name, "Kerning");
        assert_eq!(lookup("kern").unwrap().default, On);
        assert_eq!(lookup("ss01").unwrap().name, "Stylistic Set 1");
        assert_eq!(lookup("ss20").unwrap().name, "Stylistic Set 20");
        assert_eq!(lookup("cv99").unwrap().name, "Character Variant 99");
    }

    #[test]
    fn rejects_tags_outside_the_registry() {
        for tag in ["ss00", "ss21", "cv00", "ss1", "ss+1", "zzzz", "", "é"] {
            assert_eq!(lookup(tag), None, "{tag}");
        }
    }
}
