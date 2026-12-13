#import "spacing.typ": line-spacing

// Table of contents, list of figures and list of tables, laid out like
// Word's generated ones in the template.

// Word's right tab for the page numbers: 450.5 pt from the left margin.
#let page-tab = 450.5pt

// Dot leader that fills the rest of the line up to the page number. Word
// puts its dots on a fixed grid (one dot width apart, counted from the left
// margin), so the dots of every line sit in the same columns.
#let dot-leader(number) = box(width: 1fr, context {
  let start = here().position().x
  let margin = page.margin
  let x0 = if type(margin) == dictionary { margin.left } else { margin }
  if type(x0) == relative { x0 = x0.length }
  x0 = x0.to-absolute()
  let end = x0 + page-tab - measure(number).width
  let step = measure[.].width
  let first = calc.ceil((start - x0) / step)
  let last = calc.floor((end - x0) / step)
  set text(top-edge: "baseline", bottom-edge: "baseline")
  for k in range(first, last) {
    place(top + left, dx: x0 + k * step - start, [.])
  }
})

// One line: optional number in a box of `prefix-width`, the title, the dot
// leader and the page number. A long title wraps under itself.
#let outline-line(indent: 0pt, prefix: none, prefix-width: 0pt, title, number) = block(
  width: page-tab,
  inset: (left: indent),
  {
    set par(justify: false, first-line-indent: 0pt)
    let rest = [#title#dot-leader(number)#number]
    if prefix == none { rest } else {
      grid(columns: (prefix-width, 1fr), prefix, rest)
    }
  },
)

// TABLE OF CONTENTS: single spacing, bold 12 pt, 6 pt before each line.
// Chapters at the margin with the title at 0.5 in; sections indented 12 pt
// with the title 0.5 in ("1.1.") or 0.67 in ("1.1.1.") after the number.
#let table-of-contents() = {
  // The template has an empty paragraph between the heading and the list.
  v(19.66pt)
  show link: set text(fill: black)
  show: line-spacing.with(1.0)
  show outline.entry: it => block(
    above: 6pt,
    below: 0pt,
    text(size: 12pt, weight: "bold", {
      // Khmer OS Siemreap has no bold face, so thicken Khmer text instead.
      show regex("[\u{1780}-\u{17FF}]+"): set text(stroke: 0.03em + black)
      link(it.element.location(), outline-line(
        indent: if it.level == 1 { 0pt } else { 12pt },
        prefix: it.prefix(),
        prefix-width: if it.level <= 2 { 0.5in } else { 48pt },
        it.body(),
        it.page(),
      ))
    }),
  )
  outline(title: none, depth: 3)
}

// LIST OF FIGURES / LIST OF TABLES: "Figure 1: Caption ….. 3", regular
// 12 pt, single spacing, no space between lines.
#let list-of(kind) = {
  show link: set text(fill: black)
  show: line-spacing.with(1.0)
  set text(font: "Times New Roman", size: 12pt, weight: "regular")
  show outline.entry: it => block(
    above: 0pt,
    below: 0pt,
    link(it.element.location(), outline-line([#it.prefix(): #it.body()], it.page())),
  )
  outline(target: figure.where(kind: kind), title: none)
}
