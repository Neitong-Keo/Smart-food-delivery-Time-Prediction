#import "../func/header-numbering.typ": content-header-numbering

// Chapter headings "I. INTRODUCTION" (16 pt) and section headings
// "1.1. …", "1.1.1. …" (14 pt), as in the template: 1.5 line spacing, 8 pt
// before a section heading, nothing after. The title starts at the next
// 0.5 in tab stop after the number. Each chapter starts on a new page.
#let numbered-header(body) = {
  set heading(numbering: content-header-numbering)
  show heading: it => {
    if it.level == 1 { pagebreak(weak: true) }
    let size = if it.level == 1 { 16pt } else if it.level <= 3 { 14pt } else { 12pt }
    let indent = if it.level <= 3 { 0pt } else { 0.5in }
    set text(size: size, weight: "bold")
    set par(first-line-indent: 0pt, justify: false)
    let number = if it.numbering != none { counter(heading).display(it.numbering) }
    block(
      above: if it.level == 1 { 0pt } else { 8pt },
      below: 0pt,
      sticky: true,
      context {
        let tab = 0.5in
        let number-width = if number == none { 0pt } else {
          calc.max(1, calc.ceil(measure(number).width / tab)) * tab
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
// lists, References and Appendices. Each starts on a new page. The heading
// uses the line spacing of its page (2.5 lines on the Acknowledgment, 2.0 on
// the Khmer abstract …), which leaves the gap the template has under it.
#let centered-unnumbered-header(body) = {
  show heading: it => {
    pagebreak(weak: true)
    set text(size: 16pt, weight: "bold")
    set par(first-line-indent: 0pt, justify: false)
    block(width: 100%, above: 0pt, below: 0pt, sticky: true, align(center, it.body))
  }

  body
}
