= INTRODUCTION <ch_introduction>

This project applies machine learning to an everyday question in food
delivery: how long will this order take? It combines data cleaning, real road
distances from a route planner and five supervised regression models, and puts
the result in a web application where anyone can place a test order on a map
and see every model's estimate.

== Presentation of Project

Smart Food Delivery Time Prediction is a web application backed by a Python
training workflow. In the application, a user chooses a restaurant in
Bengaluru, drops a pin where the food should go and picks when the order is
placed. The route planner returns the distance along the road, and the user
sets the details of the rider who accepted the order: their rating, the
condition of their vehicle, how many other orders they carry on the same trip,
and the weather and traffic. Five models then predict the delivery time in
minutes: a median baseline, linear regression, a decision tree, a random forest
and XGBoost. The application ranks them by how accurate each one was on similar
past orders and shows the best estimate in large type. A second page, *Test
orders*, replays real orders that no model saw during training and compares
each prediction with the real delivery time, and a *Technical* section explains
the data, the cleaning, the split, the training and the evaluation.

== Problematic

Delivery apps show an arrival time as soon as an order is placed, and
customers judge the service by whether it is kept. An estimate that is too
short makes the customer wait and complain; one that is too long makes them
cancel or order from a competitor. A fixed rule, such as "about 25 minutes"
or "a few minutes per kilometre", ignores what actually slows a delivery down.

Specific challenges identified in our analysis include:

- *Distance is not enough:* the straight-line distance between restaurant and
  customer explains little of the delivery time. Traffic, weather, the rider
  and the number of orders on the trip matter as much or more.
- *No road distance in the data:* the dataset gives coordinates only. A model
  trained on straight-line distance would receive a different measure from the
  one a real app knows, which is the route along the roads.
- *Dirty data:* 3,640 orders place the restaurant at latitude and longitude
  zero, some
  order times are stored as fractions of a day, ratings above 5 exist, and
  several columns have missing values.
- *Leakage:* some columns are only known after the order is under way, such as
  the pickup time. A model that uses them looks accurate in testing and cannot
  be used in a real app.
- *Time:* orders follow each other in time. A random split lets a model learn
  from orders placed after the ones it is tested on, which flatters its score.

== Project Goal

Predict, in minutes, how long a food order will take once a rider has accepted
it, using only what an app knows at that moment, and measure that prediction
honestly on orders newer than any the models learned from. Build the whole
path, from the raw dataset to a deployed application that serves the models.

== Project Objectives

To address these challenges, we set the following objectives:

- Audit and clean the Zomato dataset with explicit, counted rules, and keep a
  record of every row that is changed or left out.
- Explore the data and let the findings decide the inputs, the metric and the
  split.
- Add the real road distance to every order with OSRM, the same measure the
  application receives for a live order.
- Train and tune a median baseline, linear regression, a decision tree, a
  random forest and XGBoost on the same inputs and the same chronological
  split, and score them with MAE, RMSE and R².
- Keep the test orders locked until every choice is made, and score each model
  on them once.
- Serve all five models in a web application with a map, a rider form and a
  page that checks predictions against real delivery times.

== Planning of Project

The project ran over three weeks, from the first commit on 22 November 2026 to
the report and presentation in December. @planning shows the plan; each blue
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
        table.cell(align: center)[*22–23 Nov*],
        table.cell(align: center)[*24–26 Nov*],
        table.cell(align: center)[*27–30 Nov*],
        table.cell(align: center)[*1–11 Dec*],
        table.cell(align: center)[*12 Dec*],
        table.cell(align: center)[*From 13 Dec*],
      ),
      table.cell(align: left)[Project setup, data audit and cleaning],
      ..task-row([x], [ ], [ ], [ ], [ ], [ ]),
      table.cell(align: left)[Chronological split and median baseline],
      ..task-row([x], [ ], [ ], [ ], [ ], [ ]),
      table.cell(align: left)[Web application: demo and technical pages],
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

The work was organised as a sequence of scripts, each producing a file the
next one reads: clean the CSV, add road distances, export the prepared
partitions, train the models, and export the data shown on the technical pages.
Each team member owned one part. Keo Hengneitong led the data work: the audit
notebook, the cleaning rules, the exploratory analysis, the first chronological
baseline and the prepared partitions. Rith Seyhak built the web application's
interface: the restaurant list, the delivery map, the prediction page and the
split between the demo and the technical pages. Sao Visal added the road
distances, trained and served the five models, built the ranking and the test
orders page, and deployed the application.
