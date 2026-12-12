#import "../func/header-numbering.typ": content-header-numbering
#import "spacing.typ": body-gap

// Space under a centred heading. The official template uses different line
// spacing on each front-matter page (2.5 lines on the Acknowledgment, 2.0 on
// the Khmer abstract, …); these lengths were measured from its PDF so the
// pages line up with it. Change it with `#heading-gap.update(…)` just before
// the heading.
#let front-gaps = (
  wide: 35pt, // Acknowledgment, abstracts, lists of figures and tables
  toc: 42pt, // Table of contents
  table: 20pt, // List of abbreviations (the table adds its own padding)
  normal: 15pt, // References, Appendices
)
#let heading-gap = state("heading-gap", front-gaps.normal)

// Chapter headings "I. INTRODUCTION" (16 pt) and section headings
// "1.1. …", "1.1.1. …" (14 pt). Each chapter starts on a new page.
#let numbered-header(body) = {
  set heading(numbering: content-header-numbering)
  show heading: it => {
    if it.level == 1 { pagebreak(weak: true) }
    let size = if it.level == 1 { 16pt } else if it.level <= 3 { 14pt } else { 12pt }
    let indent = if it.level <= 3 { 0pt } else { 0.5in }
    set text(size: size, weight: "bold")
    set par(first-line-indent: 0pt, justify: false, leading: 0.65em)
    let number = if it.numbering != none { counter(heading).display(it.numbering) }
    block(
      above: if it.level == 1 { 0pt } else { body-gap + 8pt },
      below: body-gap + 3pt,
      sticky: true,
      context {
        // Like a Word tab stop: the title starts 0.5 in after the number, or
        // just after it when the number is longer than that.
        let number-width = if number == none { 0pt } else if it.level > 3 {
          measure(number).width + 6pt
        } else {
          calc.max(0.5in, measure(number).width + 6pt)
        }
        grid(
          columns: (indent, number-width, 1fr),
          [], number, it.body,
        )
      },
    )
  }

  body
}

// Centred, unnumbered headings: Acknowledgment, abstracts, table of contents,
// lists, References and Appendices. Each starts on a new page.
#let centered-unnumbered-header(body) = {
  show heading: it => {
    pagebreak(weak: true)
    set text(size: 16pt, weight: "bold")
    set par(first-line-indent: 0pt, justify: false)
    context block(
      width: 100%,
      below: heading-gap.get(),
      sticky: true,
      align(center, it.body),
    )
  }

  body
}
