= INTRODUCTION <ch_introduction>

Food delivery apps show an arrival time for every order, and customers judge
the service by whether that time is kept. This project uses supervised machine
learning to predict the delivery time of an order in minutes. The prediction
uses the order, its route and the rider who accepted it. We cleaned a public
dataset of 45,584 food orders and added the road distance of each order with a
route planner. We then compared four regression models under the same rules
and served them in a web application, where anyone can place a test order on a
map and see the estimate of every model. This chapter presents the project, the
problem, the goal and objectives, and the project plan.

== Presentation of Project

Smart Food Delivery Time Prediction is a web application supported by a Python
training workflow. The website has three parts:

- *Demo page:* choose a restaurant in Bengaluru, place a pin where the food
  should go, and enter the order time and the details of the rider who
  accepted the order. Four models predict the delivery time. The page
  highlights the model that was most accurate on similar past orders, and a
  table lists the estimate of every model.
- *Test orders page:* replay real orders that no model saw during training and
  compare each prediction with the actual delivery time.
- *Technical pages:* explain the dataset, exploratory analysis, cleaning rules,
  data split, training and evaluation.

== Problematic

Delivery apps show an arrival time as soon as an order is placed. If the
estimate is too short, the customer waits and complains. If it is too long,
the customer may cancel or order somewhere else. A fixed rule, such as "about
25 minutes" or "a few minutes per kilometre", does not account for the
conditions of each trip.

Our analysis found these challenges:

- Straight-line distance explains little of the delivery time. Traffic,
  weather, the rider and the number of orders on the trip matter just as much
  or more.
- The dataset gives coordinates but no road distance. A model trained on
  straight-line distance would get a different measure from the one a real app
  uses, which is the route along the roads.
- The data contains errors. 3,640 orders place the restaurant at latitude and
  longitude zero, some order times are stored as fractions of a day, some
  ratings are above 5, and several columns have missing values.
- Some columns, such as pickup time, are only known after delivery has
  started. A model that uses them looks accurate in testing but cannot work in
  a real app. This is called data leakage.
- Orders happen over time. A random split would let a model learn from orders
  placed after the ones it is tested on. This makes its score look better than
  it really is.

== Project Goal

Our goal is to predict how many minutes a food order will take after a rider
accepts it. The models may only use information an app has at that moment, and
they are tested on orders that are newer than any they learned from. The
project covers the full path, from the raw dataset to a deployed application
that serves the models.

== Project Objectives

- Clean the dataset with counted rules and add the road distance of every
  order with OSRM.
- Train and tune four models with the same inputs and the same time-based
  split. Score each model once on the test orders with MAE, RMSE and R².
- Serve all four models in a web application.

== Planning of Project

The project ran for three weeks, from the first commit on 22 November 2026 to
the report and presentation in December. @planning shows the plan. Each blue
cell marks a period when the task was worked on.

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
      table.cell(align: left)[Model comparison, release checks, technical report pages],
      ..task-row([ ], [ ], [ ], [x], [ ], [ ]),
      table.cell(align: left)[Rider-assigned models, ranking, test orders page],
      ..task-row([ ], [ ], [ ], [ ], [x], [ ]),
      table.cell(align: left)[Report, slides, rehearsal],
      ..task-row([ ], [ ], [ ], [ ], [ ], [x]),
    )
  ],
  caption: [Planning of Project],
) <planning>

Each team member owned one part of the project. Keo Hengneitong led the data
work. This covered the audit notebook, cleaning rules, exploratory analysis,
first time-based baseline and prepared data partitions. Rith Seyhak built the
web interface, including the restaurant list, delivery map, prediction page and
the split between the demo and technical pages. Sao Visal added the road
distances, trained and served the four models, built the model ranking and the
test orders page, and deployed the application.
