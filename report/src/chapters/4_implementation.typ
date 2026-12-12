#import "../func/diagram.typ": arr-down, arr-left, arr-right, arr-up, flow, node

= IMPLEMENTATION <ch_implementation>

This chapter describes how the workflow and the application were built, the
application's flow and architecture, how the models are ranked for each order,
and then presents the results.

== Development Method

Every step of the workflow is a script that reads the file the previous step
wrote, so each stage can be rerun and inspected on its own (@fig_dev). The
model inputs, the input limits and the cleaning thresholds live in one
configuration file that the training code, the API and the tests all read, so
they cannot drift apart. Training writes a manifest with the split, the
settings tried and the validation and test scores of every model, and an
export step turns the manifest and the data into the JSON files the technical
pages display.

#figure(
  block(width: 100%)[
    #flow(
      node[`ingest`\ clean the CSV],
      node[`enrich_routes`\ OSRM distances],
      node[`prepare`\ partitions],
      node(dark: true)[`train_models`\ 5 pipelines],
      node[`export_report`\ JSON for the pages],
    )
    #v(4pt)
    #grid(columns: (1fr, 1fr, 1fr, 1fr, 1fr), [], [], [], arr-down, arr-down)
    #v(4pt)
    #grid(
      columns: (1fr, 1fr),
      column-gutter: 16pt,
      node[*FastAPI backend*\ loads every saved pipeline and the test predictions],
      node[*Next.js website*\ demo, test orders and technical pages],
    )
  ],
  kind: image,
  caption: [From the workflow scripts to the backend and the website],
) <fig_dev>

Automated tests check the API, the cleaning rules, the routing and the
training, and confirm that the configured input limits match the prepared
data. On every push to the main branch, GitHub Actions installs the pinned
library versions, trains the five models and runs the tests. The deployment
then builds the model bundle from the same commit as the website, and checks
that the models the API loaded give the same scores as the report before the
new version goes live.

== Application Flow

A prediction takes eight steps (@fig_flow). The road distance is always the
real route; if OSRM cannot find one, for example because the pin is more than
500 m from a road, the application asks the user to move the pin instead of
falling back to a straight line. The API warns when an order is outside the
range of the training data (a road distance outside 1.49 to 39.51 km, or an
order hour from 1 to 7 AM, when the dataset has no orders) and declines
to predict below 0.1 km or above 40 km.

#figure(
  block(width: 100%)[
    #flow(
      node[1\. Choose a restaurant],
      node[2\. Drop a pin on the map],
      node[3\. OSRM returns the road route],
      node[4\. Set order time, festival and rider],
    )
    #v(4pt)
    #grid(columns: (1fr, 1fr, 1fr, 1fr), [], [], [], arr-down)
    #v(4pt)
    #grid(
      columns: (1fr, 16pt, 1fr, 16pt, 1fr, 16pt, 1fr),
      align: horizon,
      node[8\. Show the best estimate and the table],
      arr-left,
      node(dark: true)[7\. Rank models by error on similar orders],
      arr-left,
      node(dark: true)[6\. All five pipelines predict],
      arr-left,
      node[5\. API builds the nine inputs],
    )
  ],
  kind: image,
  caption: [Application flow; the second row runs from right to left],
) <fig_flow>

The models run again whenever the user changes a setting, so the page shows
directly how traffic, weather or another order on the trip changes the
estimate. The arrival time is the order time plus the predicted minutes, in
the restaurant's time zone.

== System Architecture

The browser talks to the Next.js server, which serves the pages and forwards
`/api` requests to the FastAPI backend, so the site and the API share one
address (@fig_architecture). The browser calls the map services directly:
OpenFreeMap for the map tiles, Photon for address search and OSRM for the
route. FastAPI loads the five saved pipelines at start-up, checks that each one
expects the configured input columns, and reads the test predictions
for the ranking and the test orders page. Docker Compose runs the API and the
website on a virtual private server, behind an nginx server that provides
HTTPS.

#figure(
  block(width: 100%)[
    #grid(
      columns: (1fr, 16pt, 1fr, 16pt, 1fr),
      align: horizon,
      node[*Browser*\ pages, map, rider form],
      arr-right,
      node[*Next.js server*\ pages; forwards `/api`],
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
      node[*Model bundle*: one `joblib` pipeline per model, the manifest and the test predictions, built by CI from the same commit],
    )
  ],
  kind: image,
  caption: [System architecture],
) <fig_architecture>

== Ranking the Models for Each Order <sec_ranking>

The test scores say which model is best on average, but not which is best for
a particular order: one model may be better on short trips in light traffic
and another in a jam. The application therefore ranks the five models for
every order by their error on the test orders most like it. The distance
between the current order $a$ and a test order $b$ adds the differences of the
inputs, each scaled so that one unit means a comparable change:

$ d(a, b) = & (|Delta "road km"|) / 3 + (|Delta "hour"|) / 2 + (|Delta "rating"|) / 0.3 \
  & + |Delta "vehicle"| + |Delta "other orders"| + sum_c bb(1)[a_c != b_c] $

where the last sum adds one for each categorical input $c$ (festival, city
type, weather, traffic) that differs. For each model, the application takes
the 300 test orders with the smallest distance, averages that model's absolute
error on them, and ranks the models by this local error. The top model's
prediction is the headline number. Because the test orders were never used for
training or tuning, this ranking does not reward a model for memorising them.

The training workflow also measures a range around the selected model's
prediction. The 10th and 90th percentiles of its errors on the validation
orders give two offsets, and the range for a new order is

$ [hat(y) - 6.20, thick hat(y) + 6.45] "minutes" $

rounded outward to whole minutes, a simple form of conformal prediction
@lei2018. @tab_eta shows how often this range contained the real delivery
time on the test orders. The application currently shows the point estimate
only.

== Results and Discussion

All results come from the single scoring of the 5,463 test orders, which no
model saw during training or tuning.

=== Quantitative Results

*Overall.* @tab_results and @fig_mae summarise the validation and test scores. Every model
beats the median baseline by a wide margin. XGBoost has the lowest error on
both sets: 3.98 minutes on validation and 3.90 on test, with an $R^2$ of 0.70,
against 7.30 minutes and an $R^2$ of about 0 for the baseline. The random
forest is only 0.03 minutes behind. The test errors are slightly lower than
the validation errors for every model, because the final models were refitted
on the validation orders as well, so tuning did not overfit the validation
set. No model is biased on average: the mean signed errors of the four
learned models are within 0.05 minutes of zero.

#figure(
  table(
    columns: (24%, 13%, 13%, 13%, 13%, 12%, 12%),
    align: (left, right, right, right, right, right, right),
    table.header(
      [*Model*], [*Val. MAE*], [*Val. RMSE*], [*Test MAE*], [*Test RMSE*], [*Test R²*], [*Bias*],
    ),
    [Median baseline], [7.77], [9.71], [7.30], [9.17], [−0.01], [−0.81],
    [Linear Regression], [5.10], [6.40], [4.98], [6.23], [0.54], [+0.05],
    [Decision Tree], [4.28], [5.54], [4.19], [5.40], [0.65], [−0.03],
    [Random Forest], [4.02], [5.16], [3.93], [5.06], [0.69], [−0.01],
    [*XGBoost*], [*3.98*], [*5.10*], [*3.90*], [*4.97*], [*0.70*], [−0.03],
  ),
  caption: [Validation and test scores (minutes, except R²)],
) <tab_results>

#figure(
  image("../media/figures/evaluation-mae.png", width: 95%),
  caption: [Validation and test MAE of each model],
) <fig_mae>

*Tuning.* Depth mattered most. A decision tree of depth 3 had a validation MAE
of 5.49 minutes and one of depth 8 had 4.28; for XGBoost, depth 5 beat depth 3
at every learning rate. Adding trees beyond 100 for the random forest, or 150
for XGBoost at a learning rate of 0.1, changed the error by less than 0.01
minutes, so the models are not short of trees.

*What the models use.* The rider's rating, the traffic and the weather are the
most important inputs for every tree-based model, followed by the road
distance, the vehicle condition and the other orders on the trip
(@fig_importance). Shuffling the rating or the traffic raises the XGBoost error
by about 1.5 minutes each. The order hour adds almost nothing once traffic is
known, probably because traffic already carries most of the time-of-day
effect seen in the EDA. Linear regression relies on the same inputs but less
strongly, because it cannot model their interactions.

#figure(
  image("../media/figures/training-importance.png", width: 100%),
  caption: [Permutation importance on the validation orders],
) <fig_importance>

*Errors.* @fig_scatter compares the XGBoost predictions with the real times
for a sample of test orders, and @fig_error_hist shows the distribution of the
errors. The errors of the learned models are centred on zero and most are
within about six minutes, while the baseline's errors are spread widely. The errors
depend on the length of the delivery (@fig_by_actual): every model predicts
too long for the shortest deliveries (XGBoost by 3.6 minutes for orders of 10
to 19 minutes) and too short for the longest (by 4.8 minutes for orders of 40
minutes or more). The models pull extreme cases towards the average, because
the inputs do not fully explain why a delivery was unusually fast or slow.

#figure(
  image("../media/figures/evaluation-scatter.png", width: 60%),
  caption: [XGBoost predictions against the actual delivery time (test sample)],
) <fig_scatter>

#figure(
  image("../media/figures/evaluation-errors-compare.png", width: 95%),
  caption: [Distribution of the test errors for three of the models],
) <fig_error_hist>

#figure(
  image("../media/figures/evaluation-by-actual.png", width: 100%),
  caption: [Test error by actual delivery time],
) <fig_by_actual>

*Bengaluru and the range.* The application's restaurants are in Bengaluru, so
we also scored the 519 Bengaluru test orders separately. The errors there are
almost the same as overall: XGBoost 3.89 minutes, the random forest 3.96, the
decision tree 4.20, linear regression 4.78 and the baseline 7.01. The range of
@sec_ranking, about 13.7 minutes wide, contained the real time for 86.7% of the
test orders, both overall and in Bengaluru (@tab_eta). This is above the
nominal 80% because the range is rounded outward to whole minutes. For the
long deliveries it falls to 74.2%, and nearly all of the misses are late
arrivals, which matches the underestimation seen in @fig_by_actual.

#figure(
  table(
    columns: (34%, 16%, 16%, 17%, 17%),
    align: (left, right, right, right, right),
    table.header([*Test orders*], [*Orders*], [*Inside*], [*Too early*], [*Too late*]),
    [All], [5,463], [86.7%], [355], [370],
    [Bengaluru], [519], [86.7%], [31], [38],
    [Lasting 40 minutes or more], [488], [74.2%], [1], [125],
  ),
  caption: [How often the range around the XGBoost prediction contained the real time],
) <tab_eta>

=== Qualitative Analysis

We placed test orders through the deployed application. For an 8.2 km order
from a restaurant on Residency Road on a Saturday evening, with a rider rated
4.7, sunny weather, low traffic, one other order on the trip and a vehicle in
condition 1, the models agree closely (@fig_app_quiet): XGBoost, Random
Forest, the decision tree and linear regression predict 18 to 19 minutes, and
XGBoost is ranked first with an average error of 3.51 minutes on the 300 most
similar test orders. The baseline predicts 25 minutes, as it always does.

#figure(
  image("../media/app-predict.png", width: 100%),
  caption: [Prediction for a quiet evening order (8.2 km, sunny, low traffic)],
) <fig_app_quiet>

Changing only the conditions of the trip, to fog, a traffic jam and two other
orders on the trip, doubles the estimate (@fig_app_busy): the learned models now
predict 34 to 37 minutes. For this kind of order the random forest has the
lowest error on similar test orders, 3.94 minutes against 3.98 for XGBoost, so
it is ranked first with 36 minutes. This is the situation the ranking was built
for: the two best models are close on average, and which one to trust depends
on the order.

#figure(
  image("../media/app-predict-busy.png", width: 100%),
  caption: [The same order in fog and a traffic jam with two other orders on the trip],
) <fig_app_busy>

The test orders page replays real orders from the test set. In one run of
ten random orders (@fig_app_test), the random forest was closest six times with
an average miss of 3.4 minutes, and XGBoost averaged 4.6 minutes; on the
full test set the two are tied at 3.9 minutes. Ten orders are far too few to
rank models, which is why the application ranks them on 300 similar orders
and why we report the full test set above. The page also shows single orders
where a simple model wins: for a 23.9 km order in a jam that took 32 minutes,
linear regression predicted 33.8 minutes and XGBoost 36.4.

#figure(
  image("../media/app-test-orders.png", width: 100%),
  caption: [Test orders page after checking ten random test orders],
) <fig_app_test>

=== Discussion

The results confirm that classical models can predict food delivery times
well from what an app knows when a rider accepts an order. The two ensemble
models predict the typical order to within about four minutes, almost half the
baseline's error, and their test scores agree with their validation scores.
The EDA was a good guide: the inputs it singled out, the other orders on the
trip, the traffic, the weather and the rider, are the ones the models rely on,
and the distance helps less than intuition suggests.

The same results show the limits. The errors grow at both ends of the range,
and long deliveries are underestimated by about five minutes, which is the
expensive direction for a customer. The gap between the random forest and
XGBoost is too small to matter, and the order-level ranking shows that each is
better in different situations. Finally, the scores are only as good as the
data: the delivery points look partly generated, and the weather and traffic
were recorded during the delivery rather than at acceptance, so the scores
measure how well the models fit this dataset more than how they would perform
in a real city.
