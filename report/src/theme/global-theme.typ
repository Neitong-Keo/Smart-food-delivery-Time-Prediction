#import "spacing.typ": body-gap

#let blue = oklab(50%, -0.014, -0.08)
#let light_grey = rgb("#8a8a8a")
#let dark_grey = rgb("#585858")
// Fira Code is in the Docker image. DejaVu Sans Mono ships inside Typst, so the
// fallback exists everywhere and never adds a missing-font warning.
#let code-font = ("Fira Code", "DejaVu Sans Mono")

#let main-style(body) = {
  // ── Page ──────────────────────────────────────────────────────────────────
  // A4, normal margins (2.54 cm), page number in Times New Roman 10 pt at the
  // bottom centre. The number style (I, II … or 1, 2 …) is set in report.typ.
  set page(
    paper: "a4",
    margin: 2.54cm,
    footer: context {
      let style = here().page-numbering()
      if style != none {
        align(center, text(font: "Times New Roman", size: 10pt, counter(page).display(style)))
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
  // Justified, 1.5 line spacing, no extra space before or after paragraphs,
  // first line of every paragraph indented by one tab (0.5 in).
  set par(
    justify: true,
    first-line-indent: (amount: 0.5in, all: true),
    leading: body-gap,
    spacing: body-gap,
  )

  // ── Lists ─────────────────────────────────────────────────────────────────
  // Top-level lists are indented 0.5 in; a list inside a list gets 0.25 in
  // and a "◦" marker. That smaller indent is also how a sub-list is spotted:
  // the guideline asks to keep every sub-list on one page, so it is never
  // split (a long top-level list still flows across pages).
  let sub-indent = 0.25in
  let keep-sub-list(it) = {
    set list(indent: sub-indent, marker: [◦])
    set enum(indent: sub-indent)
    if it.indent == sub-indent { block(breakable: false, it) } else { it }
  }
  set enum(indent: 0.5in, body-indent: 1em)
  set list(indent: 0.5in, body-indent: 1em)
  show list: keep-sub-list
  show enum: keep-sub-list

  // ── Figures and tables ────────────────────────────────────────────────────
  // Captions: centred, Times New Roman italic 9 pt, the same colour for
  // figures and tables; below figures, above tables. Format "Figure X: …".
  show figure.where(kind: image): set figure.caption(position: bottom)
  show figure.where(kind: table): set figure.caption(position: top)
  set figure.caption(separator: [: ])
  show figure.caption: set text(size: 9pt, style: "italic")
  show figure.caption: set par(first-line-indent: 0pt, justify: false)
  show figure: set block(above: body-gap + 6pt, below: body-gap + 6pt)
  // A long table continues on the next page (its header row repeats) instead
  // of overflowing the page.
  show figure.where(kind: table): set block(breakable: true)

  set table(
    inset: 8pt,
    stroke: 0.5pt + luma(200),
    fill: (x, y) => if y == 0 { luma(245) } else { white },
    align: horizon,
  )
  show table: set par(justify: false, first-line-indent: 0pt, leading: 0.65em, spacing: 0.65em)
  show table: it => block(
    radius: 8pt,
    stroke: 1pt + blue.lighten(60%).desaturate(40%),
    clip: true,
    it,
  )

  // ── Code ──────────────────────────────────────────────────────────────────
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
