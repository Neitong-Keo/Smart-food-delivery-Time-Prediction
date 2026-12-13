#import "../func/logo.typ": logo
#import "../func/diagram.typ": arr-down, flow, node

= METHODOLOGY <ch_methodology>

This chapter describes the data, the exploratory analysis, the preprocessing,
the inputs, the split, the five models and their evaluation, and the tools we
used. @fig_pipeline shows the whole pipeline. The dark boxes are the steps where
the learning happens, and the second row runs from right to left.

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
  caption: [Project pipeline],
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
    [Rider], [Rider ID, age, rating, vehicle type and vehicle condition], [Rating and vehicle condition],
    [Trip], [Other orders on the trip, weather, traffic density], [All three],
    [After the order], [Time the order was picked up], [Not used (known too late)],
  ),
  caption: [Dataset columns],
) <tab_columns>

The dataset has known weaknesses. Its source does not explain how the
locations or the delivery times were recorded, and in 41,513 of the 41,944
rows with a usable pair of coordinates the customer point is offset from the
restaurant by nearly the same positive amount in latitude and longitude, which
suggests that the delivery points were generated or shifted. We therefore treat
the road distance as a property of each pair of points that may not match a
real trip, and we return to this limitation in @sec_limitations.

== Exploratory Data Analysis

Before building any model, we explored the data. Four findings shaped the
rest of the project.

First, delivery times are short and bounded. Every order took between 10 and
54 minutes, with a median of 26 and a mean of 26.3 minutes, and half of the
orders took between 19 and 32 minutes (@fig_target). Only 270 orders lie above
the upper fence of 51.5 minutes, and none take over an hour. The target needs
no transformation, and an error of a few minutes is large compared with the
spread.

#figure(
  image("../media/figures/eda-delivery-time.png", width: 95%),
  caption: [Distribution of delivery time],
) <fig_target>

Second, the conditions of the trip matter most. The number of other orders on
the same trip has the strongest effect. Orders with no other order took 22.9
minutes on average, with two others 40.5 minutes and with three 47.8 minutes
(@fig_conditions). Traffic comes next, with 21.3 minutes in low traffic and
31.2 in a jam. Sunny weather is the fastest (21.9 minutes) and fog and cloudy the
slowest (28.9). A vehicle in condition 0, the worst, adds about six minutes.
Festivals are rare, 896 orders, but those took 45.5 minutes on average against
26.0 otherwise. Of the long deliveries above the fence, 58.9% were during a
festival or carried at least two other orders.

#figure(
  image("../media/figures/eda-conditions.png", width: 100%),
  caption: [Delivery time by trip conditions],
) <fig_conditions>

Third, distance helps less than expected. Delivery time rises with the road
distance from about 21 minutes for the shortest routes to about 30 minutes at
17 km, and then stays flat (@fig_distance). The correlation between road
distance and delivery time is only 0.31. The rider's rating (−0.34) and the
other orders on the trip (0.39) are as strongly related to the delivery time
as the distance, so a model that knew only the distance would miss most of
the variation.

#figure(
  image("../media/figures/eda-distance.png", width: 100%),
  caption: [Delivery time by road distance],
) <fig_distance>

Fourth, the hour of the order matters but the day of the week does not. No
orders were placed between 1 AM and 8 AM. Morning orders, from 8 to 10 AM,
took about 19.5 minutes. Lunch orders, from 11 AM to 2 PM, and orders at 5 and
6 PM took about 27 minutes, and orders in the evening peak, from 7 to 9 PM,
about 31 minutes (@fig_hour). The day of the week has a correlation of 0.006
with the delivery time and was left out, as @sec_left_out explains.

#figure(
  image("../media/figures/eda-by-hour.png", width: 95%),
  caption: [Delivery time by order hour],
) <fig_hour>

== Data Preprocessing

=== Cleaning Rules

The cleaning step reads the raw CSV and applies one rule at a time, counting
the rows each rule touches. Rows are only removed when the target itself is
unusable. Any other bad value is set to empty and filled later inside the
model pipeline, so no order is lost because of a single wrong field. No row had a
duplicate, a conflicting order ID or an invalid delivery time, so all 45,584
rows survive cleaning. @tab_cleaning lists the rules that changed rows.

#figure(
  table(
    columns: (34%, 46%, 20%),
    align: (left, left, right),
    table.header([*Rule*], [*Action*], [*Rows*]),
    [Restaurant at (0, 0)], [Location set to empty], [3,640],
    [Straight line over 100 km], [Distance set to empty], [431],
    [Rider rating above 5], [Rating set to empty], [53],
    [Rider under 18], [Kept and flagged for review], [38],
    [Missing order time], [Timestamp set to empty], [1,731],
    [Order time written as a fraction of a day], [Converted to a clock time], [4,068],
  ),
  caption: [Cleaning rules],
) <tab_cleaning>

=== Road Distances

The models must receive the same measure in training as in the application,
and the application knows the route along the roads. We therefore asked OSRM @luxen2011 for the driving route of each unique pair of
restaurant and customer coordinates, and kept the route's length as
`road_distance_km`. A point more than 500 m from any road gets no route,
because its distance would be unreliable, and when OSRM offers an alternative
route without a ferry, that route is preferred. The 4,360 unique pairs were
cached, so the step can be stopped and resumed. The median road distance is
1.42 times the straight-line distance.

Not every order can be used for training. Of the 45,584 orders, 41,513 have
valid coordinates, 37,700 a road route, 37,614 a road distance between 0.1
and 40 km (the limits the application accepts), and 36,416 also a usable
order timestamp for the chronological split.

=== Missing Values and Encoding <sec_missing>

The remaining missing values are filled inside the model pipeline, so the
same treatment runs in training and for every live order. A numeric input is
filled with the median of the training orders. A categorical input (festival,
city type, weather and traffic) gets an `unknown` category and is then
one-hot encoded, so each category becomes its own 0 or 1 column. A category
never seen in training is ignored and does not cause an error. The medians
and categories are learned from the training orders only.

== Feature Selection

=== Model Inputs

The models predict once a rider has accepted the order, so they may use what
is known at that moment, which is the order, the route and the assigned rider.
@tab_inputs lists the nine inputs and where the application gets each one.

#figure(
  table(
    columns: (30%, 15%, 55%),
    align: (left, left, left),
    table.header([*Input*], [*Type*], [*Source in the application*]),
    [Road distance (km)], [Number], [OSRM route from the restaurant to the customer's pin],
    [Order hour], [Number], [Order time in the restaurant's time zone],
    [Festival], [Category], [Checkbox on the prediction page],
    [City type], [Category], [Stored on the restaurant (metropolitan, urban or semi-urban)],
    [Rider rating], [Number], [The assigned rider's profile, 1 to 5],
    [Vehicle condition], [Number], [The rider's vehicle record, 0 (worst) to 2],
    [Other orders on the trip], [Number], [Dispatch, 0 to 3],
    [Weather], [Category], [Conditions when the rider accepts],
    [Traffic], [Category], [Conditions when the rider accepts],
  ),
  caption: [Model inputs],
) <tab_inputs>

The dataset describes weather and traffic as measured during the delivery,
which is a few minutes after the rider accepts. The application uses the
conditions at the moment the rider accepts, which is as close as a real app
can get, so there is a small mismatch.

=== Inputs Left Out <sec_left_out>

Several columns were left out, each for a stated reason. To measure what each
would change, we refitted the selected model with that column added and
compared the validation MAE (@fig_feature_checks).

- Rider age would lower the validation MAE by 0.74 minutes, the only large
  gain. It is a personal trait the rider cannot change, so we decided that the
  estimate should not depend on it.
- Rider ID would let the model memorise individual riders, and it would fail
  for every new rider.
- Order type, vehicle type and day of week change the validation MAE by 0.02
  minutes or less, so they add complexity without a real gain.
- OSRM drive time repeats the road distance and made the error slightly
  worse.
- Pickup time is only known after the rider has collected the food, which is
  after the prediction is needed. Using it would be leakage @kaufman2012.

#figure(
  image("../media/figures/training-feature-checks.png", width: 95%),
  caption: [Effect of adding left-out inputs],
) <fig_feature_checks>

== Data Split

Orders follow each other in time, and a real app predicts orders that come
after the ones it learned from. We therefore split the 36,416 usable orders by
their order timestamp @bergmeir2012. The oldest 70% are used for training, the
next 15% for validation and the newest 15% for testing (@tab_split). The validation orders are used to choose each model's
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
  caption: [Chronological split],
) <tab_split>

== Models

All five models use the same pipeline, with the missing-value and encoding
steps of @sec_missing followed by the regressor. Each model is a scikit-learn
pipeline @pedregosa2011 saved as one file, so the application runs the same
steps that were trained. Every model receives the same nine inputs of an order
and returns one number, the predicted delivery time in minutes. They differ in
how they turn the inputs into that number. In the formulas below, $bold(x)$ is
the list of encoded inputs of an order, $y$ is its real delivery time and
$hat(y)$ is the predicted delivery time.

=== Median Baseline

The baseline is not a real model. It ignores the order completely and gives
every order the same answer, the median delivery time of the training orders,
which is 25 minutes. The median is the middle value when all delivery times are
sorted:

$ hat(y) = "median"(y_1, dots, y_n) $

where $y_1, dots, y_n$ are the delivery times of the $n$ training orders. The
baseline is the score to beat. A model that cannot do better than always
saying 25 minutes has learned nothing useful from the inputs.

=== Linear Regression

Linear regression gives each input a weight and adds them up @hastie2009. Each
weight says how many minutes one unit of that input adds or removes. For
example, the weight of the road distance says how many minutes one extra
kilometre adds, and the weight of a traffic jam says how many minutes a jam
adds compared with low traffic. The prediction is a starting value plus the
sum of all these effects:

$ hat(y) = beta_0 + sum_(j=1)^p beta_j x_j $

where $x_j$ is input number $j$, $beta_j$ is its weight, $beta_0$ is the
starting value and $p$ is the number of encoded inputs. Training chooses the
weights that make the sum of squared errors $sum_i (y_i - hat(y)_i)^2$ on the
training orders as small as possible. We also tried forcing all weights to be
positive, which was worse. Linear regression is fast and easy to read, but
every input always has the same effect. It cannot learn, for example, that
delivery time stops rising beyond 17 km, or that traffic matters more on long
routes.

=== Decision Tree

A decision tree @breiman1984 predicts by asking a series of yes or no
questions about the order, like a flowchart. A question could be "Is the
traffic a jam?" or "Is the road distance above 10 km?". Each answer leads to
the next question, until the order reaches an end point called a leaf. The
prediction is the average delivery time of the training orders that ended in
the same leaf.

To build the tree, the algorithm tries every input $j$ and every threshold $t$
and keeps the question that splits the orders into two groups with the most
similar delivery times inside each group:

$ min_(j, t) [ sum_(i in L) (y_i - overline(y)_L)^2 + sum_(i in R) (y_i - overline(y)_R)^2 ] $

where $L$ and $R$ are the orders that answer yes and no, and $overline(y)_L$
and $overline(y)_R$ are their mean delivery times. It then asks a new question
inside each group, and repeats until the tree reaches its maximum depth or a
leaf would hold too few orders. Our tree asks at most 8 questions in a row. A
tree can learn combinations of inputs that linear regression cannot, but a
single tree tends to memorise noise in the training orders.

=== Random Forest

A random forest @breiman2001 is a group of decision trees that vote. Each tree
is trained on a different random sample of the training orders, and at each
question it may only choose from a random part of the inputs. The trees
therefore come out different from each other, and each one makes different
mistakes. The forest predicts the average of all the trees:

$ hat(y) = 1/B sum_(b=1)^B T_b (bold(x)) $

where $B$ is the number of trees (200 in our model) and $T_b (bold(x))$ is the
prediction of tree number $b$ for the order. When many trees are averaged,
their individual mistakes partly cancel out, so the forest is more accurate
and more stable than one tree.

=== XGBoost

XGBoost @chen2016 also uses many decision trees, but it builds them one after
another, and each new tree learns from the mistakes of the trees before it.
The first prediction is a simple starting value. The first tree learns how
far that value is from the real delivery times, the second tree learns what
error is still left, and so on. Each new tree corrects a little of the
remaining error:

$ hat(y)^((m)) = hat(y)^((m-1)) + eta f_m (bold(x)) $

where $hat(y)^((m))$ is the prediction after $m$ trees, $f_m (bold(x))$ is the
correction of tree number $m$, and $eta$ is the learning rate, which says how
much of each correction is used. Our model uses 300 trees and a learning rate
of 0.1, so each tree fixes only 10% of what it learned, and the next trees
continue from there. Small steps make the model less likely to overreact to
unusual orders.

To keep the trees simple, XGBoost chooses them to minimise the training error
plus a penalty on their size @friedman2001 @chen2016:

$ sum_i l(y_i, hat(y)_i) + sum_m Omega(f_m), quad
  Omega(f) = gamma T + 1/2 lambda norm(w)^2 $

where $l$ is the error on one order, $T$ is the number of leaves of a tree,
$w$ are the values in its leaves, and $gamma$ and $lambda$ set how strongly
large trees and large leaf values are penalised.

=== Choice of Models

The five models form a ladder, from the simplest possible answer to the
strongest common method for tables of data. Each step adds one idea, so the
comparison shows what each idea is worth on our data.

- The median baseline is the reference point. Without it, an error of four
  minutes has no meaning, because the reader cannot tell whether the inputs
  helped at all.
- Linear regression is the simplest model that uses the inputs. It shows how
  much of the delivery time a straight-line relationship can explain. The EDA
  already suggested it would fall short, because delivery time stops rising
  beyond 17 km and the effect of the inputs depends on each other.
- The decision tree can learn thresholds and combinations of inputs, such as
  a long route in a traffic jam, and its questions can be read by a person. It
  is also the building block of the two ensembles.
- The random forest averages many trees to fix the main weakness of a single
  tree, which is that it memorises noise.
- XGBoost builds trees that correct each other. Gradient-boosted trees are a
  standard choice for tabular data such as ours, and in our tuning XGBoost had
  the lowest validation error of the five.

The ladder worked as expected. On the test orders the error fell at every step,
from 7.30 minutes for the baseline to 4.98, 4.19, 3.93 and 3.90 minutes
(@tab_results). XGBoost is the selected model because it had the lowest
validation error. The choice was made on the validation orders, so the test
orders played no part in it. The application still serves all five models and
ranks them for each order, as @sec_ranking explains.

The course also covered logistic regression, support vector machines, neural
networks and K-Means clustering. We considered each of them and did not train
them, for the reasons below. These reasons come from what each method is
designed for and from its known limits, and were not measured on this
dataset.

- Logistic regression is a classification model. It gives a probability to
  each of a fixed set of classes and picks the most likely one. Our target is a
  delivery time in minutes, which can take any value, so it is a regression
  problem. Linear regression is the version of the same idea that predicts a
  number, and it is already one of our five models.
- Support vector machines @cortes1995 look for the boundary with the widest
  margin between groups, and a version for regression exists. They become
  slow on large datasets, especially with curved kernels, and we train on
  more than 30,000 orders. They are also sensitive to the scale of the inputs,
  need careful tuning of the kernel and its settings, and are hard to explain.
- Neural networks learn patterns through layers of neurons and work best on
  images, sound and text. They need large amounts of data, more computing time
  and careful tuning, and it is hard to see how they reach a prediction. On
  tables of data of this size, tree ensembles usually match or beat them
  @grinsztajn2022.
- K-Means is an unsupervised method. It groups similar orders into clusters
  without using the delivery time, so it cannot predict the delivery time by
  itself. Our data has the real delivery time of every order, so a supervised
  model can learn from it directly.
=== Tuning

Each model has settings that are fixed before training, such as how deep a
tree may grow. We chose them by a grid search. Every combination of the values
below was trained on the training orders and scored on the validation orders,
and the combination with the lowest validation MAE was kept. The test orders
were not used. The random seed was fixed at 42. The settings are the following.

- The maximum depth is the largest number of questions a tree may ask in a
  row. A deeper tree can describe more detailed situations, but it can also
  learn noise.
- The minimum orders per leaf is the smallest group of training orders a leaf
  may hold. Larger leaves give smoother predictions, and smaller leaves give
  more detailed ones.
- The number of trees is how many trees a random forest averages, or how many
  correcting trees XGBoost adds.
- The learning rate is the share of each correction that XGBoost keeps.
- The positive weights option forces every weight of linear regression to be
  zero or above.

The median baseline has no settings. The tables below list every combination
that was tried, from the best validation MAE to the worst, with the selected
one in bold.

==== Linear Regression

Leaving the weights unrestricted gave a validation MAE of 5.098 minutes,
against 5.678 minutes with positive weights only (@tab_tune_linear). Some
inputs shorten the delivery, for example a higher rider rating, which has a
correlation of −0.34 with the delivery time. A positive weight cannot express
that, so the unrestricted model is better.

#figure(
  table(
    columns: (60%, 40%),
    align: (left, right),
    table.header([*Weights*], [*Validation MAE*]),
    [*Unrestricted*], [*5.098*],
    [Positive only], [5.678],
  ),
  caption: [Linear regression settings],
) <tab_tune_linear>

==== Decision Tree

The depth matters far more than the leaf size (@tab_tune_tree). Going from
depth 3 to 5 lowers the validation MAE from about 5.48 to 4.94 minutes, and
going to depth 8 lowers it again to 4.28. A tree of depth 3 can only separate
eight groups of orders, which is too few to describe the combinations of
traffic, weather, rider and distance. At depth 8, leaves of 20 orders are
slightly better than leaves of 80, because smaller leaves allow more detailed
groups while 20 orders are still enough for a stable average.

#figure(
  table(
    columns: (30%, 40%, 30%),
    align: (left, left, right),
    table.header([*Depth*], [*Orders per leaf*], [*Validation MAE*]),
    [*8*], [*20*], [*4.283*],
    [8], [80], [4.340],
    [5], [20], [4.940],
    [5], [80], [4.944],
    [3], [80], [5.472],
    [3], [20], [5.488],
  ),
  caption: [Decision tree settings],
) <tab_tune_tree>

==== Random Forest

The depth again decides most of the result (@tab_tune_forest). Forests of
depth 16 reach about 4.02 to 4.03 minutes, against 4.22 to 4.24 minutes for
depth 8. A single tree this deep would learn noise, but averaging many trees
cancels most of it, so the forest can use deeper trees than the single
decision tree. Leaves of 5 orders are slightly better than leaves of 20. The
number of trees hardly matters, because 200 trees improve on 100 by only
0.002 minutes. We kept 200 trees because the rule selects the lowest error,
but 100 trees would perform almost the same at half the cost.

#figure(
  table(
    columns: (22%, 30%, 20%, 28%),
    align: (left, left, left, right),
    table.header([*Depth*], [*Orders per leaf*], [*Trees*], [*Validation MAE*]),
    [*16*], [*5*], [*200*], [*4.022*],
    [16], [5], [100], [4.024],
    [16], [20], [100], [4.028],
    [16], [20], [200], [4.029],
    [8], [5], [100], [4.219],
    [8], [5], [200], [4.220],
    [8], [20], [100], [4.237],
    [8], [20], [200], [4.238],
  ),
  caption: [Random forest settings],
) <tab_tune_forest>

==== XGBoost

Trees of depth 5 beat trees of depth 3 with every learning rate and number of
trees (@tab_tune_xgb). The best depth-3 model reaches 4.121 minutes, against
3.984 for the best depth-5 model, so deeper trees capture combinations of
inputs that shallow ones miss. The learning rate and the number of trees work
together. With a learning rate of 0.03, going from 150 to 300 trees improves
the error from 4.116 to 4.006 minutes, which shows that small steps need many
trees before the model has finished learning. With a learning rate of 0.1, 150
and 300 trees differ by only 0.003 minutes, so the model has already learned
what it can. The selected setting is depth 5, a learning rate of 0.1 and 300
trees.

#figure(
  table(
    columns: (20%, 30%, 20%, 30%),
    align: (left, left, left, right),
    table.header([*Depth*], [*Learning rate*], [*Trees*], [*Validation MAE*]),
    [*5*], [*0.1*], [*300*], [*3.984*],
    [5], [0.1], [150], [3.987],
    [5], [0.03], [300], [4.006],
    [5], [0.03], [150], [4.116],
    [3], [0.1], [300], [4.121],
    [3], [0.1], [150], [4.183],
    [3], [0.03], [300], [4.260],
    [3], [0.03], [150], [4.406],
  ),
  caption: [XGBoost settings],
) <tab_tune_xgb>

Across the three tree models, the depth of the trees had the largest effect,
the leaf size and the learning rate came next, and the number of trees mattered
least once there were enough of them. After tuning, every model was refitted
with its selected settings on the training and validation orders together,
30,953 orders, so that the final models learn from the most recent data before
they are scored on the test orders.

==== Checking the Tuning with Cross-Validation

Each setting above was judged on a single validation week, so a close result
could depend on that week. To check this, we repeated the tuning with 5-fold
time-series cross-validation on the 30,953 training and validation orders. The
orders stay in time order. Each fold trains on the older orders and validates
on the next block of 5,158 newer orders, so no fold learns from orders placed
later. The score of a setting is its mean validation MAE over the five folds.
The best setting of each model was then refitted on all 30,953 orders and
scored on the same test orders as before (@tab_cv).

#figure(
  table(
    columns: (23%, 25%, 24%, 14%, 14%),
    align: (left, left, left, right, right),
    table.header(
      [*Model*], [*Single split picks*], [*Cross-validation picks*], [*Test MAE (split)*], [*Test MAE (CV)*],
    ),
    [Median baseline], [Training median], [Same], [7.301], [7.301],
    [Linear Regression], [Unrestricted], [Same], [4.984], [4.984],
    [Decision Tree], [Depth 8, 20 per leaf], [Same], [4.191], [4.191],
    [Random Forest], [Depth 16, 5 per leaf, 200 trees], [Same], [3.930], [3.930],
    [XGBoost], [Depth 5, rate 0.1, 300 trees], [Depth 5, rate 0.1, 150 trees], [3.898], [3.912],
  ),
  caption: [Single split against cross-validation],
) <tab_cv>

Cross-validation picked the same setting for four of the five models. For
XGBoost it preferred 150 trees to 300, which matches the earlier finding that
the two are almost equal at a learning rate of 0.1, and that choice scored
0.014 minutes worse on the test orders. XGBoost remained the selected model.
The error of the best settings changed by only about 0.07 to 0.10 minutes from
one fold to the next, which shows that the single validation week gave a
reliable choice. Because cross-validation did not improve the result and takes
five times longer, the training keeps the single validation split. The check
can be rerun with `python -m ml.scripts.check_cross_validation`.
== Evaluation

The main score is the mean absolute error, the average number of minutes a
prediction is off. We also report the root mean squared error, which weighs
large misses more, and the coefficient of determination $R^2$:

$ "MAE" = 1/n sum_(i=1)^n |hat(y)_i - y_i|, quad
  "RMSE" = sqrt(1/n sum_(i=1)^n (hat(y)_i - y_i)^2) $

$ R^2 = 1 - (sum_i (y_i - hat(y)_i)^2) / (sum_i (y_i - overline(y))^2) $

An $R^2$ of 0 means the model is no better than predicting the average, and 1
means it is perfect. To explain the models, we use permutation importance
@breiman2001. It measures the increase in validation MAE when one input is
shuffled across orders, which breaks its link to the delivery time:

$ I_j = "MAE"(bold(X)_("shuffled " j)) - "MAE"(bold(X)) $

Each input was shuffled five times and the increases averaged.

== Tools and Technologies

We chose tools that let us write the data and model code once and run the
same code in training and in the application. The project uses Python for the data, the models and the
backend, and TypeScript for the website.

=== Machine Learning Libraries

==== scikit-learn

#logo([scikit-learn], "scikit-learn.svg")[
scikit-learn provides linear regression, the decision tree, the random forest,
the median baseline, the imputers and one-hot encoder, the pipelines, the grid
search helpers and permutation importance @pedregosa2011. Each fitted pipeline
is saved with joblib, so the application loads the same model that was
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
FastAPI serves the backend API, which provides the restaurants, the
predictions of every model, the test orders and the dataset table @fastapi. Pydantic validates each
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
Next.js and React build the website, including the demo, the test orders page
and the technical report pages @nextjs. The Next.js server also forwards the API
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