// Line spacing measured the way Microsoft Word does it, so the PDF matches
// the official CADT template.
//
// One Word line of 12 pt Times New Roman is about 13.8 pt from baseline to
// baseline. Typst measures from one baseline to the top of the capitals on the
// next line, so the capital height (about 7.9 pt) is taken off.
#let word-lines(n) = n * 13.8pt - 7.9pt

// "1.5 lines", the spacing the guideline asks for in the body of the report.
#let body-gap = word-lines(1.5)
