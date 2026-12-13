#import "../theme/spacing.typ": line-spacing
#import "../theme/outline-style.typ": list-of, table-of-contents
#import "../func/utils.typ": abbreviation-table

// Front matter, numbered I, II, III …: Abstract, Table of Contents, List of
// Figures, List of Tables, List of Abbreviations. The `#show:
// line-spacing.with(…)` line above each heading is the line spacing the
// guideline asks for on that page; keep it.

// ─────────────────────────────────────────────────────────────────────────────
// Line spacing 2.5. One paragraph: the project, its problem, the solution and
// a short conclusion.
#show: line-spacing.with(2.5)
= ABSTRACT

A food delivery app has to tell a customer how long an order will take, and
customers lose trust when the estimate is wrong. This project predicts the
delivery time of a food order in minutes once a rider has accepted it. We use the
Zomato Delivery Operations dataset of 45,584 orders from 22 Indian cities,
add the real road distance of every order with the OSRM route planner, and
split the 36,416 usable orders by time so that every model is tested on newer
orders than it learned from. A median baseline, linear regression, a decision
tree, a random forest and XGBoost use the same nine inputs. XGBoost reaches a
mean absolute error (MAE) of 3.90 minutes on the test orders, against 7.30
minutes for the baseline, with an R² of 0.70. All five models are served in a
web application that ranks them for each order. Long deliveries remain
underestimated by about five minutes.

// ─────────────────────────────────────────────────────────────────────────────
// DO NOT EDIT: generated from the headings.
#show: line-spacing.with(1.5)
= TABLE OF CONTENTS
#table-of-contents()

// ─────────────────────────────────────────────────────────────────────────────
// DO NOT EDIT: generated from the figure captions.
#show: line-spacing.with(2.5)
= LIST OF FIGURES
#list-of(image)

// ─────────────────────────────────────────────────────────────────────────────
// DO NOT EDIT: generated from the table captions.
= LIST OF TABLES
#list-of(table)

// ─────────────────────────────────────────────────────────────────────────────
// Keep the abbreviations in alphabetical order.
= LIST OF ABBREVIATIONS

#abbreviation-table(
  [API], [Application Programming Interface],
  [CI], [Continuous Integration],
  [CSV], [Comma-Separated Values (file format)],
  [EDA], [Exploratory Data Analysis],
  [HTTPS], [Hypertext Transfer Protocol Secure],
  [MAE], [Mean Absolute Error],
  [OSRM], [Open Source Routing Machine],
  [R²], [Coefficient of determination],
  [RMSE], [Root Mean Squared Error],
  [XGBoost], [Extreme Gradient Boosting],
)
