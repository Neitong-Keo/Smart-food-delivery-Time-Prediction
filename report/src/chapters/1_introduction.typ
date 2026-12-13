= INTRODUCTION <ch_introduction>

Food delivery apps show customers an arrival time for every order, and
customers judge the service by how well that time is kept. In this project we
use supervised machine learning to predict the delivery time of an order in
minutes, from the order, its route and the rider who accepted it. We clean a
public dataset of 45,584 food orders, add the real road distance of each order
with a route planner, compare five regression models under the same rules,
and serve them in a web application where anyone can place a test order on a
map and see every model's estimate. This chapter presents the project, the
problem it addresses, its goal and objectives, and how the work was planned.

== Presentation of Project

Smart Food Delivery Time Prediction is a web application backed by a Python
training workflow. The website has three parts.

- The Demo page lets a user choose a restaurant in Bengaluru, drop a pin where
  the food should go, and set the order time and the details of the rider who
  accepted the order. Five models predict the delivery time. The page shows
  the model that was most accurate on similar past orders, and a table below
  lists the estimate of every model.
- The Test orders page replays real orders that no model saw during training
  and compares each model's prediction with the real delivery time.
- The Technical pages explain the project on the website itself, with pages
  for the dataset, the exploratory analysis, the cleaning rules, the data
  split, the training and the evaluation.

== Problematic

Delivery apps show an arrival time as soon as an order is placed, and
customers judge the service by whether it is kept. If the estimate is too
short, the customer waits and complains. If it is too long, the customer may
cancel or order from a competitor. A fixed rule such as "about 25 minutes" or
"a few minutes per kilometre" ignores the things that slow a delivery down.

Our analysis found the following challenges.

- The straight-line distance between restaurant and customer explains little
  of the delivery time. Traffic, weather, the rider and the number of orders
  on the trip matter as much or more.
- The dataset gives coordinates only and no road distance. A model trained on
  the straight-line distance would get a different measure from the one a
  real app knows, which is the route along the roads.
- The data has errors. 3,640 orders place the restaurant at latitude and
  longitude zero, some order times are stored as fractions of a day, some
  ratings are above 5, and several columns have missing values.
- Some columns, such as the pickup time, are only known after the order is
  under way. A model that uses them looks accurate in testing but cannot be
  used in a real app. This problem is called leakage.
- Orders follow each other in time. A random split lets a model learn from
  orders placed after the ones it is tested on, which makes its score look
  better than it would be in practice.

== Project Goal

The goal is to predict how many minutes a food order will take once a rider
has accepted it, using only what an app knows at that moment, and to test the
prediction on orders that are newer than any the models learned from. The
project covers the whole path, from the raw dataset to a deployed application
that serves the models.

== Project Objectives

- Clean the dataset with counted rules and add the road distance of every
  order with OSRM.
- Train and tune five models on the same inputs and the same chronological
  split, and score each once on the test orders with MAE, RMSE and R².
- Serve all five models in a web application.

== Planning of Project

The project ran over three weeks, from the first commit on 22 November 2026 to
the report and presentation in December. @planning shows the plan. Each blue
cell is a period in which the task was worked on.

#figure(
  align(center)[
    #set text(size: 9pt)

    #let task-row(..periods) = (
      ..periods
        .pos()
        .map(w => {
          if w == [x] {
            table.cell(fill: rgb("#299ddc"))[]
          } else {
            []
          }
        }),
    )

    #table(
      columns: (34%, ..(66% / 6,) * 6),
      table.header(
        table.cell(align: center)[*Task*],
        table.cell(align: center)[*22-23 Nov*],
        table.cell(align: center)[*24-26 Nov*],
        table.cell(align: center)[*27-30 Nov*],
        table.cell(align: center)[*1-11 Dec*],
        table.cell(align: center)[*12 Dec*],
        table.cell(align: center)[*From 13 Dec*],
      ),
      table.cell(align: left)[Project setup, data audit and cleaning],
      ..task-row([x], [ ], [ ], [ ], [ ], [ ]),
      table.cell(align: left)[Chronological split and median baseline],
      ..task-row([x], [ ], [ ], [ ], [ ], [ ]),
      table.cell(align: left)[Web application with demo and technical pages],
      ..task-row([x], [x], [ ], [ ], [ ], [ ]),
      table.cell(align: left)[Road distances, first models, deployment],
      ..task-row([ ], [x], [ ], [ ], [ ], [ ]),
      table.cell(align: left)[EDA notebook, prepared data, model comparison],
      ..task-row([ ], [ ], [x], [ ], [ ], [ ]),
      table.cell(align: left)[Five models, release checks, technical report pages],
      ..task-row([ ], [ ], [ ], [x], [ ], [ ]),
      table.cell(align: left)[Rider-assigned models, ranking, test orders page],
      ..task-row([ ], [ ], [ ], [ ], [x], [ ]),
      table.cell(align: left)[Report, slides, rehearsal],
      ..task-row([ ], [ ], [ ], [ ], [ ], [x]),
    )
  ],
  caption: [Planning of Project],
) <planning>

Each team member owned one part. Keo Hengneitong led the data work, which
covered the audit notebook, the cleaning rules, the exploratory analysis, the
first chronological baseline and the prepared partitions. Rith Seyhak built
the interface of the web application, including the restaurant list, the
delivery map, the prediction page and the split between the demo and the
technical pages. Sao Visal added the road
distances, trained and served the five models, built the ranking and the test
orders page, and deployed the application.
