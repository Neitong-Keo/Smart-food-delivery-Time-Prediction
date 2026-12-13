#import "../func/diagram.typ": arr-down, arr-right, arr-up, node

= IMPLEMENTATION <ch_implementation>

This chapter describes how the methodology was built into a working system.
It first explains how the workflow scripts, the backend and the website fit
together, and then how the application decides which of the five models to
show for a given order. It ends with the results, covering the scores of
every model on the test orders, the inputs the models rely on, where they make
their largest errors, and how the predictions behave in the deployed
application.

== System Overview

Every step of the workflow is a script that reads the file the previous step
wrote. The scripts clean the CSV, add road distances, prepare the partitions,
train the models and export the data for the technical pages. The model inputs
and their limits live in one configuration file that the training code, the
API and the tests all read, so they cannot drift apart.

The browser talks to the Next.js server, which serves the pages and forwards
`/api` requests to the FastAPI backend (@fig_architecture). The browser calls
the map services directly, using OpenFreeMap for the tiles, Photon for address
search and OSRM for the route. FastAPI loads the five saved pipelines at
start-up and reads the test predictions used for the ranking. If OSRM finds no
route, the application asks the user to move the pin and does not fall back
to a straight line. The API also declines to predict below 0.1 km or above
40 km. The models run again whenever the user changes a setting, so the page
shows directly how traffic, weather or another order on the trip changes the
estimate.

#figure(
  block(width: 100%)[
    #grid(
      columns: (1fr, 16pt, 1fr, 16pt, 1fr),
      align: horizon,
      node[*Browser*\ pages, map, rider form],
      arr-right,
      node[*Next.js server*\ pages, forwards `/api`],
      arr-right,
      node(dark: true)[*FastAPI*\ 5 pipelines, input limits, ranking],
    )
    #v(4pt)
    #grid(columns: (1fr, 16pt, 1fr, 16pt, 1fr), arr-down, [], [], [], arr-up)
    #v(4pt)
    #grid(
      columns: (1fr, 16pt, 2fr),
      align: horizon,
      node[*Map services*\ OpenFreeMap tiles, Photon search, OSRM routes],
      [],
      node[*Model bundle*\ one `joblib` pipeline per model, the manifest and the test predictions, built by CI from the same commit],
    )
  ],
  kind: image,
  caption: [System architecture],
) <fig_architecture>

== Ranking the Models for Each Order <sec_ranking>

The test scores show which model is best on average, but a different model
may be best for a particular order. One model may be better on short trips in
light traffic and another in a jam. The application therefore ranks the five
models for every order by their error on the test orders most like it. The
distance between the current order $a$ and a test order $b$ adds the
differences of the inputs, each scaled so that one unit means a comparable
change:

$ d(a, b) = & (|Delta "road km"|) / 3 + (|Delta "hour"|) / 2 + (|Delta "rating"|) / 0.3 \
  & + |Delta "vehicle"| + |Delta "other orders"| + sum_c bb(1)[a_c != b_c] $

where the last sum adds one for each categorical input $c$ (festival, city
type, weather, traffic) that differs. For each model, the application takes
the 300 test orders with the smallest distance, averages that model's absolute
error on them, and ranks the models by this local error. The prediction of the
top model is the headline number. Because the test orders were never used for
training or tuning, this ranking does not reward a model for memorising them.

== Results and Discussion

All results come from the single scoring of the 5,463 test orders, which no
model saw during training or tuning.

=== Quantitative Results

@tab_results and @fig_mae summarise the validation and test scores. Every
model beats the median baseline by a wide margin. XGBoost has the lowest error
on both sets, with 3.98 minutes on validation and 3.90 on test and an $R^2$ of
0.70. The baseline reaches 7.30 minutes and an $R^2$ of about 0. The random
forest is only 0.03 minutes behind XGBoost. The test errors are slightly lower
than the validation errors for every model, so tuning did not overfit the
validation set.

#figure(
  table(
    columns: (25%, 15%, 15%, 15%, 15%, 15%),
    align: (left, right, right, right, right, right),
    table.header(
      [*Model*], [*Val. MAE*], [*Val. RMSE*], [*Test MAE*], [*Test RMSE*], [*Test R²*],
    ),
    [Median baseline], [7.77], [9.71], [7.30], [9.17], [−0.01],
    [Linear Regression], [5.10], [6.40], [4.98], [6.23], [0.54],
    [Decision Tree], [4.28], [5.54], [4.19], [5.40], [0.65],
    [Random Forest], [4.02], [5.16], [3.93], [5.06], [0.69],
    [*XGBoost*], [*3.98*], [*5.10*], [*3.90*], [*4.97*], [*0.70*],
  ),
  caption: [Validation and test scores (minutes, except R²)],
) <tab_results>

#figure(
  image("../media/figures/evaluation-mae.png", width: 95%),
  caption: [Validation and test MAE of each model],
) <fig_mae>

The rider's rating, the traffic and the weather are the most important inputs
for every tree-based model, followed by the road distance, the vehicle
condition and the other orders on the trip (@fig_importance). Shuffling the
rating or the traffic raises the XGBoost error by about 1.5 minutes each. The
order hour adds almost nothing once traffic is known, probably because
traffic already carries most of the time-of-day effect seen in the EDA.

#figure(
  image("../media/figures/training-importance.png", width: 100%),
  caption: [Permutation importance on the validation orders],
) <fig_importance>

The errors of the learned models are centred on zero and most are within
about six minutes, while the errors of the baseline are spread widely
(@fig_error_hist). The errors also depend on the length of the delivery
(@fig_by_actual). Every model predicts too long for the shortest deliveries
(XGBoost by 3.6 minutes for orders of 10 to 19 minutes) and too short for the
longest (by 4.8 minutes for orders of 40 minutes or more). The models pull
extreme cases towards the average, because the inputs do not fully explain
why a delivery was unusually fast or slow.

#figure(
  image("../media/figures/evaluation-errors-compare.png", width: 95%),
  caption: [Distribution of the test errors for three of the models],
) <fig_error_hist>

#figure(
  image("../media/figures/evaluation-by-actual.png", width: 100%),
  caption: [Test error by actual delivery time],
) <fig_by_actual>

=== Qualitative Analysis

We placed test orders through the deployed application. For an 8.2 km order
on a Saturday evening, with a rider rated 4.7, sunny weather, low traffic and
one other order on the trip, the learned models agree on 18 to 19 minutes and
XGBoost is ranked first. We then changed only the conditions, to fog, a
traffic jam and two other orders on the trip. The learned models now predict
34 to 37 minutes (@fig_app_busy). For this kind of order the random forest has
the lowest error on similar test orders, 3.94 minutes against 3.98 for
XGBoost, so it is ranked first. The two best models are close on average, and
the ranking picks the one that did better on orders like this one.

#figure(
  image("../media/app-predict-busy.png", width: 100%),
  caption: [Prediction for an 8.2 km evening order in fog and a traffic jam with two other orders on the trip],
) <fig_app_busy>

=== Discussion

The results show that classical models can predict food delivery times well
from what an app knows when a rider accepts an order. The two ensembles are
within about four minutes on a typical order, which is almost half the error
of the baseline. The models also rely on the same inputs that the EDA pointed
to. Long deliveries, however, are underestimated by about five minutes. The
scores also say more about how well the models fit this dataset than about
how they would perform in a real city (@sec_limitations).
