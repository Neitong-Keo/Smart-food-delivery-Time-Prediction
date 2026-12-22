#import "../func/diagram.typ": arr-down, arr-right, arr-up, node

= IMPLEMENTATION <ch_implementation>

This chapter explains how we built the methodology into a working system. It
first shows how the workflow scripts, backend and website fit together. It then
explains which model gives the estimate and how the models can be compared for
one order. Finally, it presents the results: the test scores of every model, the
inputs the models rely on, where they make their largest errors, and how the
predictions behave in the deployed application.

== System Overview

Each step of the workflow is a script that reads the file written by the
previous step. The scripts clean the CSV, add road distances, prepare the data
split, train the models and export the data for the technical pages. The model
inputs and their limits are defined in one configuration file. The training
code, API and tests all read this file, so they cannot drift apart.

The browser loads the website from the Next.js server. Next.js serves the pages
and forwards `/api` requests to the FastAPI backend (@fig_architecture). The
browser calls the map services directly, using OpenFreeMap for map tiles,
Photon for address search and OSRM for routes. FastAPI loads the four saved
pipelines when it starts and reads the test predictions used for the
comparison.

If OSRM cannot find a route, the application asks the user to move the pin. It
does not fall back to a straight-line distance. The API also refuses to predict
below 0.1 km or above 40 km. The model runs again whenever the user changes a
setting, so the page shows directly how traffic, weather or another order on
the trip changes the estimate (@fig_demo).

#figure(
  block(width: 100%)[
    #grid(
      columns: (1fr, 16pt, 1fr, 16pt, 1fr),
      align: horizon,
      node[*Browser*\ pages, map, rider form],
      arr-right,
      node[*Next.js server*\ pages, forwards `/api`],
      arr-right,
      node(dark: true)[*FastAPI*\ 4 pipelines, input limits, comparison],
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

#figure(
  image("../media/app-predict.png", width: 100%),
  caption: [Demo page with the estimate for one order],
) <fig_demo>

== Comparing the Models for One Order <sec_ranking>

The demo shows one estimate from XGBoost, the model with the lowest validation
error. The test scores show which model is best on average, but a different
model may do better on a particular kind of order. For example, one model may
do better on short trips in light traffic and another in a jam. The API can
therefore also compare the four models for one order, using their error on the
most similar test orders.
The distance between the current order $a$ and a test order $b$ adds up the
differences of the inputs. Each difference is scaled so that one unit means a
comparable change:

$ d(a, b) = & (|Delta "road km"|) / 3 + (|Delta "hour"|) / 2 + (|Delta "rating"|) / 0.3 \
  & + |Delta "vehicle"| + |Delta "other orders"| + sum_c bb(1)[a_c != b_c] $

where the last sum adds one for each categorical input $c$ (festival, city
type, weather, traffic) that differs. For each model, the application takes the
300 test orders with the smallest distance and averages the model's absolute
error on them. A lower error means the model did better on orders like this
one. The test orders were never used for training or tuning, so this comparison
does not reward a model for memorising them.

The test orders page compares the models in a more direct way. It takes a real
order from the test set, runs all four models on it, and ranks them by how
close they come to the actual delivery time.

== Results and Discussion

All results come from a single scoring of the 5,463 test orders. No model saw
these orders during training or tuning.

=== Quantitative Results

@tab_results and @fig_mae summarise the validation and test scores. All errors
are in minutes. Every model beats the median baseline by a wide margin. XGBoost
has the lowest error on both sets, with 3.98 minutes on validation and 3.90 on
test, and an $R^2$ of 0.70. The baseline reaches 7.30 minutes and an $R^2$ of
about 0. The neural network is practically tied with XGBoost: its test MAE is
also 3.90 minutes, and its RMSE is 0.03 minutes higher. For every
model, the test error is slightly lower than the validation error, so tuning
did not overfit the validation set.

#figure(
  table(
    columns: (25%, 15%, 15%, 15%, 15%, 15%),
    align: (left, right, right, right, right, right),
    table.header(
      [*Model*], [*Val. MAE*], [*Val. RMSE*], [*Test MAE*], [*Test RMSE*], [*Test R²*],
    ),
    [Median baseline], [7.77], [9.71], [7.30], [9.17], [−0.01],
    [Linear Regression], [5.10], [6.40], [4.98], [6.23], [0.54],
    [Neural Network], [4.00], [5.13], [3.90], [5.01], [0.70],
    [*XGBoost*], [*3.98*], [*5.10*], [*3.90*], [*4.97*], [*0.70*],
  ),
  caption: [Validation and test scores],
) <tab_results>

#figure(
  image("../media/figures/evaluation-mae.png", width: 95%),
  caption: [MAE of each model],
) <fig_mae>

Rider rating, traffic and weather are the most important inputs for both the
neural network and XGBoost. Road distance, vehicle condition and the number of other
orders come next (@fig_importance). Shuffling the rating or the traffic raises
the XGBoost error by about 1.5 minutes each. Order hour adds almost nothing
once traffic is known. This is probably because traffic already carries most of
the time-of-day effect seen in the data analysis.

#figure(
  image("../media/figures/training-importance.png", width: 100%),
  caption: [Permutation importance],
) <fig_importance>

The errors of the trained models are centred close to zero, and most are within
about six minutes. The baseline errors are spread much more widely
(@fig_error_hist). The errors also depend on how long the delivery took
(@fig_by_actual). Every model predicts too much time for the shortest
deliveries and too little for the longest. For XGBoost, the overestimate is 3.6
minutes for orders of 10 to 19 minutes, and the underestimate is 4.8 minutes
for orders of 40 minutes or more. The neural network underestimates these long
orders slightly more, by 5.4 minutes. The models pull unusual cases towards the
average, because the inputs do not fully explain why a delivery was unusually
fast or slow.

#figure(
  image("../media/figures/evaluation-errors-compare.png", width: 95%),
  caption: [Distribution of test errors],
) <fig_error_hist>

#figure(
  image("../media/figures/evaluation-by-actual.png", width: 100%),
  caption: [Test error by actual delivery time],
) <fig_by_actual>

=== Qualitative Analysis

We compared the models on one order under two sets of conditions. The order was
8.2 km long, on a Saturday evening, with a rider rated 4.7. In the quiet case,
the weather was sunny, traffic was low and there was one other order on the
trip. We then changed only the conditions to fog, a traffic jam and two other
orders on the trip. @tab_scenarios shows the predictions, with each model's
average error on the 300 most similar test orders.

#figure(
  table(
    columns: (28%, 18%, 18%, 18%, 18%),
    align: (left, right, right, right, right),
    table.header(
      [*Model*], [*Quiet: predicted*], [*Quiet: similar error*], [*Busy: predicted*], [*Busy: similar error*],
    ),
    [Median baseline], [25], [5.36], [25], [6.19],
    [Linear Regression], [18], [5.00], [34], [5.18],
    [Neural Network], [19], [3.57], [36], [4.05],
    [*XGBoost*], [*18*], [*3.52*], [*35*], [*3.98*],
  ),
  caption: [Predictions for one order in two situations (minutes)],
) <tab_scenarios>

The three trained models agree closely and add 16 or 17 minutes for the busy
conditions, while the baseline cannot react. XGBoost has the lowest error on
similar orders in both cases. The neural network is less than 0.1 minutes
behind each time.

=== Discussion

The results show that classical machine learning models can predict food
delivery time well, using only what an app knows when a rider accepts an order.
The neural network and XGBoost are within about four minutes on a typical order,
which is almost half the error of the baseline. The models also rely on the inputs
that the data analysis pointed to. However, long deliveries are underestimated
by about five minutes. The scores also describe how well the models fit this
dataset, not how they would perform in a real city (@sec_limitations).
