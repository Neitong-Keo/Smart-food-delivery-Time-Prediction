// Cover page in the CADT style: the background (building photo, CADT logo,
// orange bars and website) and the ministry logo come from the official
// cover; the text is set on top in white and orange.

#import "../theme/spacing.typ": line-spacing

#let cadt-orange = rgb(238, 125, 49)

#page(
  margin: (top: 4.6cm, bottom: 3.2cm, x: 2.5cm),
  background: image("../media/cover-background.jpg", width: 100%, height: 100%),
  foreground: place(top + left, dx: 281.1pt, dy: 56.9pt,
    image("../media/cover-ministry-logo.png", width: 268.5pt)),
)[
  #set par(first-line-indent: 0pt, justify: false)
  #show: line-spacing.with(1.0)
  #set align(center)
  #set text(fill: white)

  #text(size: 14pt)[Fundamentals of Machine Learning report on]

  #v(0.5cm)
  #text(size: 28pt, weight: "bold")[Smart Food Delivery Time Prediction]

  #v(0.4cm)
  #text(size: 13pt)[
    Predicting How Long a Food Order Takes\
    from the Road Route and the Assigned Rider
  ]

  #v(1.1cm)
  #text(size: 14pt)[Submitted By:]
  #v(0.25cm)
  #text(size: 16pt, weight: "bold", fill: cadt-orange)[
    Sao Visal\
    Keo Hengneitong\
    Rith Seyhak
  ]

  #v(0.8cm)
  #text(size: 14pt)[Course Lecturers:]
  #v(0.25cm)
  #text(size: 16pt, weight: "bold", fill: cadt-orange)[
    Soklay HENG\
    Sokchovy MONIRATH
  ]

  #v(0.8cm)
  #text(size: 13pt)[Date of Presentation: *December 2026*]

  #v(1fr)
  #text(size: 14pt, weight: "bold", fill: cadt-orange)[Department of Computer Science]
  #v(0.3cm)
  #text(size: 14pt, weight: "bold")[Faculty of Digital Engineering]
]
