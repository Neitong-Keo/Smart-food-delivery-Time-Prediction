// Small helpers for box-and-arrow diagrams drawn directly in Typst.

#import "../theme/spacing.typ": line-spacing

#let dark-fill = rgb("#1f3b63")
#let line-grey = luma(150)

// One box. `dark: true` marks a step where learning happens.
#let node(body, dark: false, width: 100%) = box(
  width: width,
  inset: (x: 5pt, y: 7pt),
  radius: 4pt,
  fill: if dark { dark-fill } else { luma(246) },
  stroke: 0.8pt + if dark { dark-fill } else { line-grey },
  {
    // Body paragraphs are justified, indented and 1.5-spaced; boxes are not.
    set par(justify: false, first-line-indent: 0pt)
    set text(size: 9pt, fill: if dark { white } else { black })
    align(center + horizon, line-spacing(1.0, body))
  },
)

#let arrow(dir) = align(center + horizon, text(size: 13pt, fill: luma(100), dir))
// Named arr-… so they don't hide Typst's own `left` and `right` alignments.
#let arr-right = arrow[→]
#let arr-left = arrow[←]
#let arr-down = arrow[↓]
#let arr-up = arrow[↑]

// Boxes in one row, joined by arrows: flow(a, b, c).
#let flow(..nodes, gap: 16pt) = {
  let items = nodes.pos()
  let cells = ()
  for (i, item) in items.enumerate() {
    if i > 0 { cells.push(arr-right) }
    cells.push(item)
  }
  grid(
    columns: items.enumerate().map(((i, _)) => if i == 0 { (1fr,) } else { (gap, 1fr) }).flatten(),
    align: horizon,
    ..cells,
  )
}
