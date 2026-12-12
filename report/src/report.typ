// Entry point of the report. Pages run in this order: the cover (no page
// number), the front matter (I, II, III …), the chapters (1, 2, 3 …), then
// the references and appendices.
//
// Only edit the chapter list between the markers below.

#import "theme/global-theme.typ": main-style
#import "theme/header-style.typ": centered-unnumbered-header, front-gaps, heading-gap, numbered-header

#set document(
  title: "Smart Food Delivery Time Prediction",
  author: ("Sao Visal", "Keo Hengneitong", "Rith Seyhak"),
)

#show: main-style

// Every table in this report fits on one page, so keep each table with its
// caption instead of letting it break across pages.
#show figure.where(kind: table): set block(breakable: false)

// Cover page: no page number.
#set page(numbering: none)
#include "chapters/0_cover.typ"

// Front matter: pages numbered I, II, III …
#set page(numbering: "I")
#counter(page).update(1)
#show: centered-unnumbered-header

#include "chapters/0_intro.typ"

// Chapters: pages numbered 1, 2, 3 …
#set page(numbering: "1")
#counter(page).update(1)
#show: numbered-header

// ========= Move these files to reorder ======================================

#include "chapters/1_introduction.typ"
#include "chapters/2_literature.typ"
#include "chapters/3_methodology.typ"
#include "chapters/4_implementation.typ"
#include "chapters/5_conclusion.typ"

// ============================================================================

#set heading(numbering: none)
#show: centered-unnumbered-header
#heading-gap.update(front-gaps.normal)

// IEEE style only: references are numbered [1], [2] … in the order they are
// first cited. Only cited entries of references.bib are printed.
= REFERENCES
#bibliography("references.bib", style: "ieee", title: none)

#include "chapters/x_appendices.typ"
