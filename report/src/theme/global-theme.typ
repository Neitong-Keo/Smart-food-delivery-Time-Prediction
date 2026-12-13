#import "spacing.typ": empty-line, khmer-lines, line-spacing

#let blue = oklab(50%, -0.014, -0.08)
#let light_grey = rgb("#8a8a8a")
#let dark_grey = rgb("#585858")
// Fira Code is in the Docker image. DejaVu Sans Mono ships inside Typst, so the
// fallback exists everywhere and never adds a missing-font warning.
#let code-font = ("Fira Code", "DejaVu Sans Mono")
// Colour of the figure and table captions in the official template.
#let caption-colour = rgb("#0E2841")

#let main-style(body) = {
  // ── Page ──────────────────────────────────────────────────────────────────
  // A4, normal margins (2.54 cm), page number in Times New Roman 10 pt at the
  // bottom centre, on the same baseline as in the Word template. The number
  // style (I, II … or 1, 2 …) is set in report.typ.
  set page(
    paper: "a4",
    margin: 2.54cm,
    footer-descent: 31.59pt,
    footer: context {
      let style = here().page-numbering()
      if style != none {
        set text(font: "Times New Roman", size: 10pt, top-edge: "baseline", bottom-edge: "baseline")
        align(center, counter(page).display(style))
      }
    },
  )

  // ── Base text ─────────────────────────────────────────────────────────────
  // Times New Roman 12 pt for English, Khmer OS Siemreap 12 pt for Khmer.
  set text(
    font: ("Times New Roman", "Khmer OS Siemreap"),
    size: 12pt,
    lang: "en",
    hyphenate: false,
  )
  // Justified, 1.5 line spacing, no space before or after paragraphs, first
  // line of every paragraph indented by one tab (0.5 in). The line spacing
  // comes from `line-spacing` (see spacing.typ), so Typst's own leading and
  // paragraph spacing are switched off.
  show: line-spacing.with(1.5)
  show: khmer-lines
  set par(
    justify: true,
    first-line-indent: (amount: 0.5in, all: true),
    leading: 0pt,
    spacing: 0pt,
  )
  set block(spacing: 0pt)

  // ── Lists ─────────────────────────────────────────────────────────────────
  // Bullets as in the Word template (left 0.5 in, hanging 0.25 in): the
  // marker sits 0.25 in from the margin and the text, wrapped lines included,
  // starts at 0.5 in, in line with the first-line indent of the paragraphs.
  // A sub-list moves both 0.5 in further right and uses Word's "o" marker.
  // The guideline asks to keep every sub-list on one page, so it is never
  // split (a long top-level list still flows across pages).
  let hang = 0.25in
  let top-marker = box(width: hang, align(left)[•])
  let sub-marker = box(width: hang, align(left, text(font: "Courier New")[o]))
  let sub-indent = 0.25in
  let keep-sub-list(it) = {
    set list(marker: sub-marker)
    set enum(indent: sub-indent)
    let nested = if it.func() == list { it.marker == sub-marker } else { it.indent == sub-indent }
    if nested { block(breakable: false, it) } else { it }
  }
  set enum(indent: 0.5in, body-indent: 1em)
  set list(indent: hang, body-indent: 0pt, marker: top-marker)
  show list: keep-sub-list
  show enum: keep-sub-list

  // ── Figures and tables ────────────────────────────────────────────────────
  // As in the template: captions centred, Times New Roman italic 9 pt, single
  // spacing, the same colour for figures and tables, "Figure X: …". A figure
  // caption sits 8.45 pt under the picture; a table caption sits 10 pt (plus
  // 0.8 pt, because the template's table caption is set in the taller Aptos
  // font) above the table. One empty line follows every figure and table, as
  // on the sample page of the template.
  set figure.caption(separator: [: ])
  show figure.caption: set text(size: 9pt, style: "italic", fill: caption-colour)
  show figure.caption: set par(first-line-indent: 0pt, justify: false)
  show figure.caption: line-spacing.with(1.0)

  show figure.where(kind: image): it => block(
    width: 100%,
    breakable: false,
    below: 10pt + empty-line,
    {
      set par(first-line-indent: 0pt, justify: false)
      v(1pt)
      align(center, it.body)
      v(8.45pt)
      align(center, it.caption)
    },
  )
  // A long table continues on the next page instead of overflowing it; its
  // caption always stays with the first rows.
  show figure.where(kind: table): it => block(
    width: 100%,
    breakable: true,
    below: empty-line,
    {
      set par(first-line-indent: 0pt, justify: false)
      block(sticky: true, below: 10.8pt, align(center, it.caption))
      it.body
    },
  )

  // Plain tables like Word's "Table Grid": 0.5 pt black lines, 5.4 pt side
  // padding, single-spaced text. The small side insets put the outer lines
  // exactly where Word draws them.
  set table(
    inset: (x: 5.4pt, y: 0.25pt),
    stroke: 0.5pt + black,
    align: left + top,
  )
  show table: it => block(inset: (left: 0.25pt, right: 0.43pt), breakable: true, {
    set par(justify: false, first-line-indent: 0pt)
    line-spacing(1.0, it)
  })

  // ── Equations ─────────────────────────────────────────────────────────────
  // Block spacing is 0 in this theme, so give display equations their own gap
  // from the text and from each other.
  show math.equation.where(block: true): set block(above: 8pt, below: 8pt)

  // ── Code ──────────────────────────────────────────────────────────────────
  // Code keeps its own, tighter line spacing.
  show raw: set text(top-edge: "cap-height", bottom-edge: "baseline")

  // Folder trees: write them in a ```folder block to grey out the tree lines.
  show raw.where(lang: "folder", block: true): it => {
    show regex("#.*"): set text(fill: light_grey)
    show regex("/"): set text(fill: dark_grey)
    show regex("[├─│└]"): set text(fill: dark_grey.lighten(50%))
    set par(leading: 1em)
    it
  }

  show raw.where(block: false): it => box(
    fill: oklab(97.52%, -0.001, -0.003),
    inset: (x: 3pt),
    outset: (y: 3pt),
    radius: 3pt,
    stroke: 0.5pt + luma(240),
    text(fill: oklab(20%, -0.000, -0.100), font: code-font, it),
  )

  show raw.where(block: true): it => {
    set par(justify: false, first-line-indent: 0pt, leading: 0.65em)
    box(
      fill: oklab(97.52%, -0.001, -0.003),
      stroke: 0.5pt + luma(240),
      inset: 8pt,
      radius: 6pt,
      width: 100%,
      text(font: code-font, size: 10pt, it),
    )
  }

  // ── Links, citations and cross-references ─────────────────────────────────
  show link: set text(fill: blue)
  show cite: it => text(fill: blue, it)

  // "Figure X" and "Table X" are bold when cited in the text, as the
  // guideline asks. A heading reference prints "Section 2.1".
  show ref: it => {
    let el = it.element
    if el == none {
      // A bibliography citation: styled by the `show cite` rule above.
      it
    } else if el.func() == heading {
      let num = numbering(el.numbering, ..counter(heading).at(el.location()))
      let clean-num = if num.ends-with(".") { num.slice(0, -1) } else { num }
      link(it.target, text(fill: blue, [#el.supplement #clean-num]))
    } else if el.func() == figure {
      text(fill: blue, weight: "bold", it)
    } else {
      text(fill: blue, it)
    }
  }

  body
}
