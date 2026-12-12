#import "../func/logo.typ": logo
#import "../func/diagram.typ": arr-down, flow, node

= METHODOLOGY <ch_methodology>

This chapter describes the data, what the exploratory analysis showed, how
the data was cleaned and given road distances, which inputs the models use
and why, how the orders were split in time, the five models and how they were
evaluated, and finally the tools and technologies. @fig_pipeline shows the
whole pipeline.

#figure(
  block(width: 100%)[
    #flow(
      node[Raw CSV\ 45,584 orders],
      node[Cleaning\ 11 counted rules],
      node[Road distances\ OSRM],
      node[Chronological split\ 70 / 15 / 15],
    )
    #v(4pt)
    #grid(columns: (1fr, 1fr, 1fr, 1fr), [], [], [], arr-down)
    #v(4pt)
    #flow(
      node[Serve in the web app\ FastAPI + Next.js],
      node(dark: true)[Score once\ on test orders],
      node(dark: true)[Refit on training\ + validation],
      node(dark: true)[Tune 5 models\ on validation],
    )
  ],
  kind: image,
  caption: [The pipeline; dark boxes are where the learning happens. The second row runs from right to left],
) <fig_pipeline>

== Dataset

We use the Zomato Delivery Operations Analytics dataset published on Kaggle
@zomato_dataset. It contains 45,584 food delivery orders with 20 columns,
placed between 11 February and 7 April 2022. The rider identifiers start with
a city code, which shows 22 different cities in India. Every row is one
delivered order, and the target is the column `Time_taken (min)`, the delivery
time in whole minutes. @tab_columns groups the columns and shows which ones the
models use.

#figure(
  table(
    columns: (27%, 48%, 25%),
    align: (left, left, left),
    table.header([*Group*], [*Columns*], [*Use in the models*]),
    [Target], [Delivery time in minutes], [Predicted],
    [Order], [Order date, order time, order type, festival, city type], [Order hour, festival and city type],
    [Locations], [Restaurant and customer latitude and longitude], [Turned into the road distance],
    [Rider], [Rider ID, age and rating; vehicle type and condition], [Rating and vehicle condition],
    [Trip], [Other orders on the trip, weather, traffic density], [All three],
    [After the order], [Time the order was picked up], [Not used (known too late)],
  ),
  caption: [The 20 columns of the dataset, grouped],
) <tab_columns>

The dataset has known weaknesses. Its source does not explain how the
locations or the delivery times were recorded, and in 41,513 of the 41,944
rows with a usable pair of coordinates the customer point is offset from the
restaurant by nearly the same positive amount in latitude and longitude, which
suggests that the delivery points were generated or shifted. We therefore treat
the road distance as a measured property of each pair of points, not as proof
of a real trip, and we come back to this limitation in @sec_limitations.

== Exploratory Data Analysis

Before building any model, we explored the data. Four findings shaped the
rest of the project.

*Delivery times are short and bounded.* Every order took between 10 and 54
minutes, with a median of 26 and a mean of 26.3 minutes; half of the orders
took between 19 and 32 minutes (@fig_target). Only 270 orders lie above the
upper fence of 51.5 minutes, and none take over an hour. The target is
therefore well behaved: no transformation is needed, and an error of a few
minutes is large relative to the spread.

#figure(
  image("../media/figures/eda-delivery-time.png", width: 95%),
  caption: [Delivery time of the 45,584 orders],
) <fig_target>

*The conditions of the trip matter most.* The number of other orders on the
same trip has the strongest effect: orders with no other order took 22.9
minutes on average, with two others 40.5 minutes and with three 47.8 minutes
(@fig_conditions). Traffic follows: 21.3 minutes in low traffic and 31.2 in a
jam. Sunny weather is the fastest (21.9 minutes) and fog and cloudy the
slowest (28.9). A vehicle in condition 0, the worst, adds about six minutes.
Festivals are rare, 896 orders, but those took 45.5 minutes on average against
26.0 otherwise. Of the long deliveries above the fence, 58.9% were during a
festival or carried at least two other orders.

#figure(
  image("../media/figures/eda-conditions.png", width: 100%),
  caption: [Delivery time by traffic, weather, other orders on the trip and vehicle condition],
) <fig_conditions>

*Distance helps, but less than expected.* Delivery time rises with the road
distance from about 21 minutes for the shortest routes to about 30 minutes at
17 km, and then stays flat (@fig_distance). The correlation between road
distance and delivery time is only 0.31. The rider's rating (−0.34) and the
other orders on the trip (0.39) are as strongly related to the delivery time
as the distance (@fig_correlation), so a model that knew only the distance
would miss most of the variation.

#figure(
  image("../media/figures/eda-distance.png", width: 100%),
  caption: [Orders by road distance and delivery time, with the mean and middle half per 2 km],
) <fig_distance>

#figure(
  image("../media/figures/eda-correlation.png", width: 95%),
  caption: [Correlation of each numeric column with the delivery time],
) <fig_correlation>

*The hour matters, the weekday does not.* No orders were placed between 1 AM
and 8 AM. Morning orders, from 8 to 10 AM, took about 19.5 minutes; lunch orders,
from 11 AM to 2 PM, and orders at 5 and 6 PM about 27 minutes; and the
evening peak, from 7 to 9 PM, about 31 minutes (@fig_hour). The
day of the week has a correlation of 0.006 with the delivery time and was left
out, as @sec_left_out explains.

#figure(
  image("../media/figures/eda-by-hour.png", width: 95%),
  caption: [Mean delivery time per order hour],
) <fig_hour>

== Data Preprocessing

=== Cleaning Rules

The cleaning step reads the raw CSV and applies one rule at a time, counting
the rows each rule touches. Rows are only removed when the target itself is
unusable; otherwise a bad value is set to empty and filled later inside the
model pipeline, so no order is lost for a single wrong field. @tab_cleaning
lists the rules. No row had a duplicate, a conflicting order ID or an invalid
delivery time, so all 45,584 rows survive cleaning.

#figure(
  table(
    columns: (34%, 46%, 20%),
    align: (left, left, right),
    table.header([*Rule*], [*Action*], [*Rows*]),
    [Exact duplicate rows], [Dropped], [0],
    [Conflicting order IDs], [Kept and flagged], [0],
    [Missing or non-positive delivery time], [Dropped], [0],
    [Delivery over 60 minutes], [Kept and flagged for review], [0],
    [Restaurant at (0, 0)], [Location set to empty], [3,640],
    [Straight line over 100 km], [Distance set to empty], [431],
    [Rider rating above 5], [Rating set to empty], [53],
    [Rider age outside 1 to 120], [Age set to empty], [0],
    [Rider under 18], [Kept and flagged for review], [38],
    [Missing order time], [Timestamp set to empty], [1,731],
    [Order time written as a fraction of a day], [Converted to a clock time], [4,068],
  ),
  caption: [Cleaning rules and the rows each one touched],
) <tab_cleaning>

Two rules need a word of explanation. All 431 orders with a straight-line
distance over 100 km have a restaurant with negative coordinates, which puts
it thousands of kilometres away (2,216 to 19,693 km); the remaining orders are
all within 21 km in a straight line. And 4,068 order times were stored as a
fraction of a day, such as 0.5 for noon, and were converted to clock times.

=== Road Distances

The models must receive the same measure in training as in the application,
and the application knows the route along the roads, not the straight line.
We therefore asked OSRM @luxen2011 for the driving route of each unique pair of
restaurant and customer coordinates, and kept the route's length as
`road_distance_km`. A point more than 500 m from any road gets no route,
because its distance would be unreliable, and when OSRM offers an alternative
route without a ferry, that route is preferred. The 4,360 unique pairs were
cached, so the step can be stopped and resumed. The median road distance is
1.42 times the straight-line distance.

Not every order can be used for training. @fig_funnel shows how many orders
remain after each requirement: valid coordinates (41,513), a road route
(37,700), a road distance between 0.1 and 40 km, the limits the application
accepts (37,614), and a usable order timestamp for the chronological split
(36,416).

#figure(
  image("../media/figures/outliers-funnel.png", width: 95%),
  caption: [Orders remaining after each requirement for training],
) <fig_funnel>

=== Missing Values and Encoding <sec_missing>

The remaining missing values are filled inside the model pipeline, so the
same treatment runs in training and for every live order. A numeric input is
filled with the median of the training orders. A categorical input (festival,
city type, weather and traffic) gets an `unknown` category, and is then
one-hot encoded: each category becomes its own 0 or 1 column, and a category
never seen in training is ignored rather than causing an error. The medians
and categories are learned from the training orders only. @fig_missing shows
the columns with missing values in the CSV and after cleaning.

#figure(
  image("../media/figures/eda-missing.png", width: 95%),
  caption: [Rows with no value in the CSV and after cleaning, per column],
) <fig_missing>

== Feature Selection

=== Model Inputs

The models predict once a rider has accepted the order, so they may use what
is known at that moment: the order, the route and the assigned rider.
@tab_inputs lists the nine inputs and where the application gets each one.

#figure(
  table(
    columns: (30%, 15%, 55%),
    align: (left, left, left),
    table.header([*Input*], [*Type*], [*Source in the application*]),
    [Road distance (km)], [Number], [OSRM route from the restaurant to the customer's pin],
    [Order hour], [Number], [Order time in the restaurant's time zone],
    [Festival], [Category], [Checkbox on the prediction page],
    [City type], [Category], [Stored on the restaurant: metropolitan, urban or semi-urban],
    [Rider rating], [Number], [The assigned rider's profile, 1 to 5],
    [Vehicle condition], [Number], [The rider's vehicle record, 0 (worst) to 2],
    [Other orders on the trip], [Number], [Dispatch, 0 to 3],
    [Weather], [Category], [Conditions when the rider accepts],
    [Traffic], [Category], [Conditions when the rider accepts],
  ),
  caption: [The nine model inputs and their source in the application],
) <tab_inputs>

The dataset describes weather and traffic as measured during the delivery,
which is a few minutes after the rider accepts. The application uses the
conditions at acceptance, the closest a real app can get, and we note the
small mismatch.

=== Inputs Left Out <sec_left_out>

Several columns were left out on purpose, each for a stated reason. To
measure what each would change, we refitted the selected model with that
column added and compared the validation MAE (@fig_feature_checks).

- *Rider age* would lower the validation MAE by 0.74 minutes, the only large
  gain. It is a personal trait the rider cannot change, so we decided that the
  estimate should not depend on it.
- *Rider ID* would let the model memorise individual riders, and it would
  fail for every new rider.
- *Order type, vehicle type and day of week* change the validation MAE by
  0.02 minutes or less, so they add complexity for nothing.
- *OSRM drive time* repeats the road distance and made the error slightly
  worse.
- *Pickup time* is only known after the rider has collected the food, after the
  prediction is needed; using it would be leakage @kaufman2012.

#figure(
  image("../media/figures/training-feature-checks.png", width: 95%),
  caption: [Change in XGBoost validation MAE when each left-out input is added],
) <fig_feature_checks>

== Data Split

Orders follow each other in time, and a real app predicts orders that come
after the ones it learned from. We therefore split the 36,416 usable orders by
their order timestamp, not at random @bergmeir2012: the oldest 70% for
training, the next 15% for validation and the newest 15% for testing
(@tab_split, @fig_split). The validation orders are used to choose each model's
settings and to choose between models. The test orders are used once, after
every choice is made.

#figure(
  table(
    columns: (25%, 20%, 15%, 40%),
    align: (left, right, right, left),
    table.header([*Partition*], [*Orders*], [*Share*], [*Order times*]),
    [Training], [25,489], [70%], [11 Feb 08:10 to 25 Mar 19:30],
    [Validation], [5,464], [15%], [25 Mar 19:35 to 31 Mar 21:50],
    [Test], [5,463], [15%], [31 Mar 21:55 to 7 Apr 00:00],
  ),
  caption: [The chronological split],
) <tab_split>

#figure(
  image("../media/figures/split-daily.png", width: 100%),
  caption: [Orders per day in each partition],
) <fig_split>

== Models

All five models use the same pipeline: the missing-value and encoding steps of
@sec_missing, then the regressor. Each model is a scikit-learn pipeline
@pedregosa2011, saved as one file, so the application runs exactly the steps
that were trained. In the formulas below, $bold(x)$ is the vector of encoded
inputs of an order, $y$ its delivery time and $hat(y)$ the prediction.

=== Median Baseline

The baseline ignores the inputs and always predicts the median delivery time
of the training orders, 25 minutes:

$ hat(y) = "median"(y_1, dots, y_n) $

Every other model must beat it to be worth using.

=== Linear Regression

Linear regression gives each input a weight and adds them up
@hastie2009:

$ hat(y) = beta_0 + sum_(j=1)^p beta_j x_j $

The weights $beta_j$ minimise the sum of squared errors
$sum_i (y_i - hat(y)_i)^2$ on the training orders. We also tried forcing all
weights to be positive, which was worse. Linear regression cannot capture
effects such as the flat delivery time beyond 17 km, but it is fast and easy
to read.

=== Decision Tree

A regression tree @breiman1984 splits the orders on the input $j$ and the
threshold $t$ that most reduce the squared error of the two groups:

$ min_(j, t) [ sum_(i in L) (y_i - overline(y)_L)^2 + sum_(i in R) (y_i - overline(y)_R)^2 ] $

where $L$ and $R$ are the orders on each side and $overline(y)_L$,
$overline(y)_R$ their mean delivery times. It repeats this until the tree
reaches its maximum depth or a leaf would hold too few orders, and predicts
the mean of the leaf an order falls into.

=== Random Forest

A random forest @breiman2001 grows $B$ trees, each on a bootstrap sample of
the training orders and with a random subset of inputs considered at each
split, and averages them:

$ hat(y) = 1/B sum_(b=1)^B T_b (bold(x)) $

Averaging many different trees removes much of the noise a single deep tree
learns.

=== XGBoost

XGBoost @chen2016 builds trees one after another. Each new tree $f_m$ is
fitted to the errors the previous trees still make, and is added with a
learning rate $eta$:

$ hat(y)^((m)) = hat(y)^((m-1)) + eta f_m (bold(x)) $

The trees are chosen to minimise the training loss plus a penalty on their
size, $sum_i l(y_i, hat(y)_i) + sum_m Omega(f_m)$ with
$Omega(f) = gamma T + 1/2 lambda norm(w)^2$, where $T$ is the number of leaves
and $w$ the leaf values @friedman2001 @chen2016.

=== Tuning

Each model's settings were chosen by a grid search: every combination in its
grid was trained on the training orders and scored on the validation orders,
and the combination with the lowest validation MAE was kept (@tab_tuning). The
random seed was fixed at 42.

#figure(
  table(
    columns: (20%, 45%, 35%),
    align: (left, left, left),
    table.header([*Model*], [*Settings tried*], [*Selected*]),
    [Median baseline], [None], [Training median],
    [Linear Regression], [Weights unrestricted or positive only], [Unrestricted],
    [Decision Tree], [Depth 3, 5 or 8; at least 20 or 80 orders per leaf], [Depth 8, 20 per leaf],
    [Random Forest], [Depth 8 or 16; 5 or 20 per leaf; 100 or 200 trees], [Depth 16, 5 per leaf, 200 trees],
    [XGBoost], [Depth 3 or 5; learning rate 0.03 or 0.1; 150 or 300 trees], [Depth 5, rate 0.1, 300 trees],
  ),
  caption: [Settings tried for each model and the ones selected on validation],
) <tab_tuning>

After tuning, every model was refitted with its selected settings on the
training and validation orders together, 30,953 orders, so that the final
models learn from the most recent data before they are scored on the test
orders.

== Evaluation

The main score is the mean absolute error, the average number of minutes a
prediction is off. We also report the root mean squared error, which weighs
large misses more, the coefficient of determination $R^2$, and the mean signed
error, which shows whether a model predicts too long or too short on average:

$ "MAE" = 1/n sum_(i=1)^n |hat(y)_i - y_i|, quad
  "RMSE" = sqrt(1/n sum_(i=1)^n (hat(y)_i - y_i)^2) $

$ R^2 = 1 - (sum_i (y_i - hat(y)_i)^2) / (sum_i (y_i - overline(y))^2), quad
  "Bias" = 1/n sum_(i=1)^n (hat(y)_i - y_i) $

An $R^2$ of 0 means the model is no better than predicting the average, and 1
means it is perfect. To explain the models, we use permutation importance
@breiman2001: the increase in validation MAE when one input is shuffled
across orders, which breaks its link to the delivery time:

$ I_j = "MAE"(bold(X)_("shuffled " j)) - "MAE"(bold(X)) $

Each input was shuffled five times and the increases averaged. Finally, we
scored the models separately on the 519 test orders from Bengaluru, the city
the application's restaurants are in, and measured how often a range around
the prediction contains the real time (@sec_ranking).


== Tools and Technologies

In selecting the technologies, priority was given to tools that let us write
the data and model code once and run exactly the same code in training and in
the application. The project uses Python for the data, the models and the
backend, and TypeScript for the website.

=== Machine Learning Libraries

==== scikit-learn

#logo([scikit-learn], "scikit-learn.svg")[
scikit-learn provides linear regression, the decision tree, the random forest,
the median baseline, the imputers and one-hot encoder, the pipelines, the grid
search helpers and permutation importance @pedregosa2011. Each fitted pipeline
is saved with joblib, so the application loads exactly the model that was
trained.
]

==== XGBoost

#logo([XGBoost], "xgboost.png", width: 4.2cm)[
XGBoost is the gradient-boosted trees library behind the best of the five
models @chen2016. It plugs into a scikit-learn pipeline like the other models,
so it shares their preprocessing.
]

==== pandas and NumPy

#logo([pandas and NumPy], "pandas.svg", "numpy.svg")[
pandas and NumPy read the CSV, clean it and compute every summary in the
analysis @mckinney2010. Each stage of the data is stored as a Parquet file
with PyArrow, so later steps start from a saved, checked file.
]

==== Matplotlib

#logo([Matplotlib], "matplotlib.svg", width: 5cm)[
Matplotlib draws the charts in the notebooks @hunter2007. The same charts are
the figures in this report and on the technical pages of the website.
]

=== Backend Technologies

==== Python

#logo([Python], "python.svg")[
Python 3.12 runs the data workflow, the notebooks, the training scripts and the
backend, so the code that prepares the inputs for training is the code that
prepares them for a live order.
]

==== FastAPI and Pydantic

#logo([FastAPI and Pydantic], "fastapi.svg", "pydantic.svg")[
FastAPI serves the backend API: the restaurants, the predictions of every
model, the test orders and the dataset table @fastapi. Pydantic validates each
request, so an input outside the limits of the training data is refused
before it reaches a model.
]

==== OSRM

#logo([OSRM], "osrm.png", height: 2cm)[
The Open Source Routing Machine computes road routes and distances on
OpenStreetMap data @luxen2011. It gave every order in the dataset its road
distance, and it routes each live order in the application.
]

=== Frontend Technologies

==== TypeScript

#logo([TypeScript], "typescript.svg")[
TypeScript is used across the website. The request and response types of the
prediction API are written once and shared by the pages and the API client.
]

==== Next.js and React

#logo([Next.js and React], "nextjs.svg", "react.svg")[
Next.js and React build the website: the demo, the test orders page and the
technical report pages @nextjs. The Next.js server also forwards the API
requests, so the site and the API share one address.
]

==== MapLibre, OpenFreeMap and Photon

#logo([MapLibre], "maplibre.svg")[
MapLibre GL JS draws the interactive map @maplibre with tiles from OpenFreeMap
@openfreemap, and Photon provides the address search @photon. None of them
needs an API key.
]

=== Development Tools

==== Jupyter Notebook

#logo([Jupyter], "jupyter.svg")[
Jupyter notebooks hold the data audit, the baseline, the exploratory analysis
and the model evaluation, each with its findings next to the code and charts.
]

==== pytest

#logo([pytest], "pytest.svg")[
pytest runs the automated tests for the API, the cleaning, the routing, the
training and the configured input limits.
]

==== Git and GitHub

#logo([Git and GitHub], "git.svg", "github.svg")[
Git is used for version control, and GitHub hosts the code. Each member works
on a branch that is merged into the main branch through a pull request.
]

==== GitHub Actions

#logo([GitHub Actions], "github-actions.svg")[
GitHub Actions trains the models, runs the tests and deploys the application on
every push to the main branch @github_actions.
]

==== Docker Compose and nginx

#logo([Docker and nginx], "docker.svg", "nginx.svg")[
Docker Compose runs the API and the website on the server, behind an nginx
server that provides HTTPS @docker.
]

==== Typst

#logo([Typst], "typst.svg")[
Typst typesets this report from plain-text source files.
]