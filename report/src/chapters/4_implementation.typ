#import "../func/diagram.typ": arr-down, arr-right, arr-up, node

= IMPLEMENTATION <ch_implementation>

This chapter explains how we built the methodology into a working system. It
first shows how the workflow scripts, backend and website fit together. It then
explains how the application chooses which of the five models to show for an
order. Finally, it presents the results: the test scores of every model, the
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
Photon for address search and OSRM for routes. FastAPI loads the five saved
pipelines when it starts and reads the test predictions used for the ranking.

If OSRM cannot find a route, the application asks the user to move the pin. It
does not fall back to a straight-line distance. The API also refuses to predict
below 0.1 km or above 40 km. The models run again whenever the user changes a
setting, so the page shows directly how traffic, weather or another order on
the trip changes the estimate.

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

The test scores show which model is best on average, but a different model may
be best for a particular order. For example, one model may do better on short
trips in light traffic and another in a jam. The application therefore ranks
the five models for each order by their error on the most similar test orders.
The distance between the current order $a$ and a test order $b$ adds up the
differences of the inputs. Each difference is scaled so that one unit means a
comparable change:

$ d(a, b) = & (|Delta "road km"|) / 3 + (|Delta "hour"|) / 2 + (|Delta "rating"|) / 0.3 \
  & + |Delta "vehicle"| + |Delta "other orders"| + sum_c bb(1)[a_c != b_c] $

where the last sum adds one for each categorical input $c$ (festival, city
type, weather, traffic) that differs. For each model, the application takes the
300 test orders with the smallest distance and averages the model's absolute
error on them. It ranks the models by this local error and shows the top
model's prediction as the main estimate. The test orders were never used for
training or tuning, so this ranking does not reward a model for memorising
them.

== Results and Discussion

All results come from a single scoring of the 5,463 test orders. No model saw
these orders during training or tuning.

=== Quantitative Results

@tab_results and @fig_mae summarise the validation and test scores. All errors
are in minutes. Every model beats the median baseline by a wide margin. XGBoost
has the lowest error on both sets, with 3.98 minutes on validation and 3.90 on
test, and an $R^2$ of 0.70. The baseline reaches 7.30 minutes and an $R^2$ of
about 0. The random forest is only 0.03 minutes behind XGBoost. For every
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
    [Decision Tree], [4.28], [5.54], [4.19], [5.40], [0.65],
    [Random Forest], [4.02], [5.16], [3.93], [5.06], [0.69],
    [*XGBoost*], [*3.98*], [*5.10*], [*3.90*], [*4.97*], [*0.70*],
  ),
  caption: [Validation and test scores],
) <tab_results>

#figure(
  image("../media/figures/evaluation-mae.png", width: 95%),
  caption: [MAE of each model],
) <fig_mae>

Rider rating, traffic and weather are the most important inputs for every
tree-based model. Road distance, vehicle condition and the number of other
orders come next (@fig_importance). Shuffling the rating or the traffic raises
the XGBoost error by about 1.5 minutes each. Order hour adds almost nothing
once traffic is known. This is probably because traffic already carries most of
the time-of-day effect seen in the data analysis.

#figure(
  image("../media/figures/training-importance.png", width: 100%),
  caption: [Permutation importance],
) <fig_importance>

The errors of the trained models are centred on zero, and most are within
about six minutes. The baseline errors are spread much more widely
(@fig_error_hist). The errors also depend on how long the delivery took
(@fig_by_actual). Every model predicts too much time for the shortest
deliveries and too little for the longest. For XGBoost, the overestimate is 3.6
minutes for orders of 10 to 19 minutes, and the underestimate is 4.8 minutes
for orders of 40 minutes or more. The models pull unusual cases towards the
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

We placed test orders in the deployed application. We started with an 8.2 km
order on a Saturday evening. The rider rating was 4.7, the weather was sunny,
traffic was low and there was one other order on the trip. The trained models
agreed on 18 to 19 minutes, and XGBoost was ranked first. We then changed only
the conditions to fog, a traffic jam and two other orders on the trip. The
trained models now predicted 34 to 37 minutes (@fig_app_busy). For this kind of
order, the random forest had the lowest error on similar test orders, 3.94
minutes compared with 3.98 for XGBoost, so it was ranked first. The two best
models are close on average, and the ranking picks the one that did better on
orders like this one.

#figure(
  image("../media/app-predict-busy.png", width: 100%),
  caption: [Prediction for a busy evening order],
) <fig_app_busy>

=== Discussion

The results show that classical machine learning models can predict food
delivery time well, using only what an app knows when a rider accepts an order.
The two ensemble models are within about four minutes on a typical order, which
is almost half the error of the baseline. The models also rely on the inputs
that the data analysis pointed to. However, long deliveries are underestimated
by about five minutes. The scores also describe how well the models fit this
dataset, not how they would perform in a real city (@sec_limitations).
