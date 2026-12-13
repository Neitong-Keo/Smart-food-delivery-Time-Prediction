= CONCLUSION <ch_conclusion>

This project built a model that predicts how long a food order will take once
a rider has accepted it, and a web application that serves it. On the newest
orders, which no model had seen, XGBoost reached a mean absolute error of 3.90
minutes against 7.30 for the median baseline, with the random forest close
behind at 3.93.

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
    [*Training on real, current delivery data*], [Not Completed],
  ),
  caption: [Completed Tasks],
) <tab_completed>

== Experiences and Challenges

Writing every step as a script that reads the previous step's file let us
work in parallel and rerun any stage when a rule changed. The main challenge
was the distance: the dataset has only coordinates, so we ran an OSRM server
to add the road distance of every order, which cost 7,884 orders without a
usable route. The second was choosing the inputs honestly: rider age would
have lowered the error by 0.74 minutes, and we left it out on purpose, as we
did the pickup time, which is only known too late.

== Limitations <sec_limitations>

- *The data:* the delivery points look generated or shifted, the source does
  not say how the times were recorded, and the orders cover only eight weeks
  of 2022.
- *Conditions measured too late:* weather and traffic were recorded during
  the delivery, while the application uses the conditions when the rider
  accepts.
- *Long deliveries:* orders of 40 minutes or more are underestimated by about
  five minutes.
- *Restaurants:* the application's restaurants use real Bengaluru coordinates
  from the dataset, but their names, cuisines and ratings are examples.

== Future Works

- *Better inputs:* the restaurant's preparation time, live traffic along the
  route, and how many riders are free nearby.
- *Correct the long deliveries:* weight long orders more in training, or
  predict quantiles directly instead of the mean.
- *Real data:* train on recent orders from a real service in one city, such as
  Phnom Penh, with measured pickup and arrival times.
