// Line spacing that works the way Microsoft Word does it, so the PDF lines up
// with the official CADT Word template.
//
// Word gives every line a box: "single" spacing is the font's ascent +
// descent + line gap, and "1.5 lines" or "2.5 lines" multiply that box. The
// text sits at the top of the box and the extra space goes below it. Typst
// gets the same result when each line's top and bottom edges are set to
// those numbers and paragraphs get no extra leading or spacing (see
// `global-theme.typ`).

// Times New Roman: ascent + line gap above the baseline, and the full
// single-spaced line height, as fractions of the font size.
#let tnr-ascent = 0.9336em
#let tnr-line = 1.1499em

// Khmer OS Siemreap is much taller than Times New Roman, so a line that
// contains Khmer text is taller too, exactly as in Word.
#let khmer-ascent = 1.24em
#let khmer-line = 1.8247em
#let khmer-text = regex("[\u{1780}-\u{17FF}]+")

// Apply Word line spacing `lines` (1.0 = single, 1.5, 2.0, 2.5 …) to `body`.
// Use it as `#show: line-spacing.with(2.5)` or `line-spacing(1.0, body)`.
#let line-spacing(lines, body) = {
  set text(top-edge: tnr-ascent, bottom-edge: tnr-ascent - lines * tnr-line)
  body
}

// Gives Khmer text the line box Word gives it. Applied once, in
// global-theme.typ: it reads the spacing that `line-spacing` set for the
// surrounding text and uses the same spacing with the Khmer font's sizes.
#let khmer-lines(body) = {
  show khmer-text: it => context {
    let bottom = text.bottom-edge
    if type(bottom) != length { return it }
    let size = text.size
    let lines = (tnr-ascent.em * size - (bottom.abs + bottom.em * size)) / (tnr-line.em * size)
    set text(top-edge: khmer-ascent, bottom-edge: khmer-ascent - lines * khmer-line)
    it
  }
  body
}

// One empty single-spaced 12 pt line, the gap Word leaves for an empty
// paragraph.
#let empty-line = 1.1499 * 12pt
