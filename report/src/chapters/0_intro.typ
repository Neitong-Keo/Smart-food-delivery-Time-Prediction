#import "../theme/header-style.typ": front-gaps, heading-gap
#import "../theme/spacing.typ": word-lines

// Front matter, numbered I, II, III …: Abstract, Table of Contents, List of Figures, List of Tables, List of Abbreviations.

// Spacing used by the table of contents and the lists: single line spacing
// with 6 pt before each line, as in the template.
#let list-line-gap = word-lines(1.0) + 6pt

// ─────────────────────────────────────────────────────────────────────────────
#heading-gap.update(front-gaps.wide)
= ABSTRACT

A food delivery app has to tell a customer how long the order will take,
and a wrong promise costs trust either way: too short and the customer waits,
too long and the customer orders elsewhere. This project builds and evaluates
a model that predicts the delivery time of a food order in minutes, once a
rider has accepted it, and puts it in a working web application. We use the
public Zomato Delivery Operations dataset: 45,584 orders from 22 Indian cities
between 11 February and 7 April 2022. The dataset gives the restaurant and
customer coordinates but no road distance, so we added the real distance along
the road for every order with OSRM, a route planner built on OpenStreetMap.
After cleaning, 36,416 orders had a road distance and an order time, and we
split them by time: the oldest 70% for training, the next 15% for validation
and the newest 15% for testing, so the models are always scored on orders that
came after the ones they learned from.

Five models, a median baseline, linear regression, a decision tree, a random
forest and XGBoost, use the same nine inputs: road distance, order hour,
festival, city type, the rider's rating, vehicle condition, other orders on the
same trip, weather and traffic. Each was tuned on validation orders and scored
once on the 5,463 test orders. XGBoost had the lowest validation error and
reaches a mean absolute error (MAE) of 3.90 minutes on the test orders, against
7.30 minutes for always predicting the median, with an R² of 0.70; the random
forest is close behind at 3.93 minutes. The models are served by a FastAPI
backend and a Next.js website where a user picks a restaurant, drops a pin on a
map, sets the rider's details and sees all five predictions, ranked by their
error on the 300 test orders most like the current one. The results show that
classical models predict most deliveries to within about four minutes, and
they also show the limits: long deliveries are underestimated by about five
minutes, and the dataset's locations look partly generated.

// ─────────────────────────────────────────────────────────────────────────────
// DO NOT EDIT: generated from the headings.
#heading-gap.update(front-gaps.toc)
= TABLE OF CONTENTS
#{
  show link: set text(fill: black)
  set par(justify: false, first-line-indent: 0pt)
  set outline.entry(fill: repeat(box(width: 0.265em)[.]))

  show outline.entry: it => block(
    above: list-line-gap,
    below: list-line-gap,
    inset: (left: if it.level == 1 { 0pt } else { 12pt }),
    text(size: 12pt, weight: if it.level <= 2 { "bold" } else { "regular" }, {
      link(
        it.element.location(),
        if it.prefix() == none [
          #it.inner()
        ] else [
          #box(width: if it.level == 1 { 0.5in } else { 0.6in })[#it.prefix()]#it.inner()
        ],
      )
    }),
  )
  outline(title: none, depth: 3)
}

// ─────────────────────────────────────────────────────────────────────────────
// DO NOT EDIT: generated from the figure captions.
#heading-gap.update(front-gaps.wide)
= LIST OF FIGURES
#{
  set outline.entry(fill: repeat(box(width: 0.265em)[.]))
  show link: set text(fill: black)
  set par(justify: false, first-line-indent: 0pt)
  set text(font: "Times New Roman", size: 12pt, weight: "regular")
  show outline.entry: it => block(
    above: list-line-gap,
    below: list-line-gap,
    link(it.element.location(), it.indented([#it.prefix():], it.inner())),
  )
  outline(target: figure.where(kind: image), title: none)
}

// ─────────────────────────────────────────────────────────────────────────────
// DO NOT EDIT: generated from the table captions.
= LIST OF TABLES
#{
  set outline.entry(fill: repeat(box(width: 0.265em)[.]))
  show link: set text(fill: black)
  set par(justify: false, first-line-indent: 0pt)
  set text(font: "Times New Roman", size: 12pt, weight: "regular")
  show outline.entry: it => block(
    above: list-line-gap,
    below: list-line-gap,
    link(it.element.location(), it.indented([#it.prefix():], it.inner())),
  )
  outline(target: figure.where(kind: table), title: none)
}

// ─────────────────────────────────────────────────────────────────────────────
// Keep the abbreviations in alphabetical order.
#heading-gap.update(front-gaps.table)
= LIST OF ABBREVIATIONS
#table(
  columns: (1fr, 2fr),
  align: (center, center),
  table.header([*Abbreviation*], [*Explanation*]),
  [API], [Application Programming Interface],
  [CART], [Classification and Regression Trees],
  [CI], [Continuous Integration],
  [CSV], [Comma-Separated Values (file format)],
  [EDA], [Exploratory Data Analysis],
  [ETA], [Estimated Time of Arrival],
  [HTTPS], [Hypertext Transfer Protocol Secure],
  [IQR], [Interquartile Range],
  [MAE], [Mean Absolute Error],
  [OSM], [OpenStreetMap],
  [OSRM], [Open Source Routing Machine],
  [R²], [Coefficient of determination],
  [RMSE], [Root Mean Squared Error],
  [UI], [User Interface],
  [VPS], [Virtual Private Server],
  [XGBoost], [Extreme Gradient Boosting],
)
