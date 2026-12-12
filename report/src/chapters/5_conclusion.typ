= CONCLUSION <ch_conclusion>

This project built a model that predicts how long a food order will take once
a rider has accepted it, and a web application that serves it. We cleaned the
45,584 orders of the Zomato dataset with counted rules, added the real road
distance of every order with OSRM, let the exploratory analysis choose the nine
inputs, split the 36,416 usable orders by time, and trained a median baseline,
linear regression, a decision tree, a random forest and XGBoost under the same
rules. On the newest orders, which no model had seen, XGBoost reached a mean
absolute error of 3.90 minutes against 7.30 for the baseline, the random forest
3.93, and all five models run in a deployed application that ranks them for
each order.

== Completed Tasks

@tab_completed outlines the features implemented throughout the project, in
the order they were developed.

#figure(
  table(
    columns: (70%, 30%),
    align: (left, center),
    table.header([*Feature*], [*Status*]),
    [*Data audit and cleaning with counted rules*], [Completed],
    [*Chronological split and median baseline*], [Completed],
    [*Exploratory analysis*], [Completed],
    [*Road distances for every order with OSRM*], [Completed],
    [*Five models trained, tuned and tested on the same split*], [Completed],
    [*Permutation importance and checks of left-out inputs*], [Completed],
    [*Web application with map, rider form and model ranking*], [Completed],
    [*Test orders page and technical report pages*], [Completed],
    [*Deployment with Docker, HTTPS and automatic training in CI*], [Completed],
    [*Showing the ETA range in the application*], [Not Completed],
    [*Training on real, current delivery data*], [Not Completed],
  ),
  caption: [Completed Tasks],
) <tab_completed>

== Experiences and Challenges

Writing every step as a script that reads the previous step's file let us
work in parallel and rerun any stage when a rule changed. Keeping the model
inputs and the input limits in one configuration file, read by the training
code, the API and the tests, removed a whole class of bugs in which the
application quietly sends a model different inputs from the ones it was
trained on.

The first challenge was the distance. The dataset has only coordinates, and a
model trained on the straight line would have received a different measure in
the application. Adding the road distance for every order solved this, but it
needed an OSRM server and careful caching, and it cost us 7,884 orders without
a usable route. The second challenge was choosing the inputs honestly: rider
age would have lowered the error by 0.74 minutes, and we left it out on
purpose, as we did the pickup time, which is only known too late. The third
was making the comparison fair: one chronological split, one set of inputs and
one scoring of the test orders for all five models.

== Limitations <sec_limitations>

- *The data:* the delivery points look generated or shifted, the source does
  not say how the times were recorded, and the orders cover only eight weeks
  of 2022.
- *Conditions measured too late:* weather and traffic were recorded during
  the delivery, while the application uses the conditions when the rider
  accepts.
- *Long deliveries:* orders of 40 minutes or more are underestimated by about
  five minutes, and only 74.2% of them fall inside the range.
- *Orders without a route:* 7,884 orders had no road distance and could not
  be used: 4,071 had invalid coordinates and 3,813 had no route OSRM could
  find.
- *Restaurants:* the application's restaurants use real Bengaluru coordinates
  from the dataset, but their names, cuisines and ratings are examples.

== Future Works

- *Show the range:* display the arrival window with the estimate, and learn a
  wider window for long or busy orders.
- *Better inputs:* the restaurant's preparation time, live traffic along the
  route, and how many riders are free nearby.
- *Correct the long deliveries:* weight long orders more in training, or
  predict quantiles directly instead of the mean.
- *Real data:* train on recent orders from a real service in one city, such as
  Phnom Penh, with measured pickup and arrival times.
- *Keep learning:* retrain regularly on the newest orders and watch whether
  the error grows as conditions change.
