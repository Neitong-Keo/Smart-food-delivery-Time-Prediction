#import "../func/logo.typ": logo
#import "../func/diagram.typ": arr-down, flow, node

= METHODOLOGY <ch_methodology>

This chapter explains the dataset, what we found in the data analysis, how we
prepared the data, the model inputs, the data split, the five models and how we
evaluated them. It ends with the tools we used. @fig_pipeline shows the whole
workflow. The dark boxes are the steps where learning happens, and the second
row runs from right to left.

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

We used the Zomato Delivery Operations Analytics dataset from Kaggle
@zomato_dataset. It contains 45,584 food delivery orders with 20 columns,
placed between 11 February and 7 April 2022. Rider IDs start with a city code,
which shows 22 cities in India. Each row is one delivered order. The target is
the column `Time_taken (min)`, the delivery time in whole minutes. @tab_columns
groups the columns and shows which ones the models use.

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

The dataset has known weaknesses. The source does not explain how the
locations or delivery times were recorded. Also, 41,513 of the 41,944 rows with
usable coordinates have the customer point shifted from the restaurant by
almost the same positive amount in latitude and longitude. This suggests that
the delivery points were generated or shifted. We therefore treat the road
distance as a property of each pair of points, which may not match a real
trip. We return to this limitation in @sec_limitations.

== Exploratory Data Analysis

Before building any model, we explored the data. Four findings shaped the rest
of the project.

First, delivery times are short and fall in a narrow range. Every order took
between 10 and 54 minutes. The median is 26 minutes and the mean is 26.3
minutes, and half of the orders took between 19 and 32 minutes (@fig_target).
Only 270 orders are above the upper outlier limit of 51.5 minutes, and none
take more than an hour. We kept the target in minutes without transforming it.
An error of a few minutes is large compared with this spread.

#figure(
  image("../media/figures/eda-delivery-time.png", width: 95%),
  caption: [Distribution of delivery time],
) <fig_target>

Second, trip conditions matter most. The number of other orders on the same
trip has the strongest effect. Orders with no other order took 22.9 minutes on
average. This rises to 40.5 minutes with two other orders and 47.8 minutes with
three (@fig_conditions). Traffic comes next, with 21.3 minutes in low traffic
and 31.2 minutes in a jam. Sunny weather is the fastest at 21.9 minutes, while
fog and cloudy weather are the slowest at 28.9 minutes. A vehicle in condition
0, the worst, adds about six minutes. Festivals are rare, with only 896 orders,
but those orders took 45.5 minutes on average, compared with 26.0 minutes
otherwise. Of the long deliveries above the outlier limit, 58.9% happened
during a festival or carried at least two other orders.

#figure(
  image("../media/figures/eda-conditions.png", width: 100%),
  caption: [Delivery time by trip conditions],
) <fig_conditions>

Third, distance helps less than expected. Delivery time rises from about 21
minutes on the shortest routes to about 30 minutes at 17 km, then stays flat
(@fig_distance). The correlation between road distance and delivery time is
only 0.31. Rider rating (−0.34) and the number of other orders (0.39) are just
as strongly related to delivery time. A model that knew only the distance would
miss most of the variation.

#figure(
  image("../media/figures/eda-distance.png", width: 100%),
  caption: [Delivery time by road distance],
) <fig_distance>

Fourth, the order hour matters but the day of the week does not. There are no
orders between 1 AM and 8 AM. Morning orders from 8 to 10 AM took about 19.5
minutes. Lunch orders from 11 AM to 2 PM and orders at 5 and 6 PM took about 27
minutes. Orders in the evening peak, from 7 to 9 PM, took about 31 minutes
(@fig_hour). The day of the week has a correlation of only 0.006 with delivery
time, so we left it out, as @sec_left_out explains.

#figure(
  image("../media/figures/eda-by-hour.png", width: 95%),
  caption: [Delivery time by order hour],
) <fig_hour>

== Data Preprocessing

=== Cleaning Rules

The cleaning step reads the raw CSV and applies one rule at a time. It counts
how many rows each rule changes. We remove a row only when its delivery time is
unusable. For any other wrong value, we mark the value as missing and fill it
later inside the model pipeline. This way, no order is lost because of one bad
field. No row had a duplicate, a conflicting order ID or an invalid delivery
time, so all 45,584 rows remained after cleaning. @tab_cleaning lists the rules
that changed rows.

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
and the application knows the route along the roads. We therefore asked OSRM
@luxen2011 for the driving route of each unique pair of restaurant and customer
coordinates, and saved its length as `road_distance_km`. If a point is more
than 500 m from any road, it gets no route, because its distance would be
unreliable. When OSRM offers an alternative route without a ferry, we use that
route. We cached the 4,360 unique pairs so the step can be stopped and resumed.
The median road distance is 1.42 times the straight-line distance.

Not every order can be used for training. Of the 45,584 orders, 41,513 have
valid coordinates and 37,700 have a road route. Of these, 37,614 have a road
distance between 0.1 and 40 km, which are the limits the application accepts.
Finally, 36,416 also have a usable order timestamp for the time-based split.

=== Missing Values and Encoding <sec_missing>

Missing values are filled inside the model pipeline, so training and live
predictions use the same steps. A missing number is filled with the median of
the training orders. A categorical input (festival, city type, weather and
traffic) gets an `unknown` category and is then one-hot encoded. This turns
each category into its own 0 or 1 column. A category never seen in training is
ignored and does not cause an error. The medians and categories are learned
from the training orders only.

== Feature Selection

=== Model Inputs

The models make their prediction after a rider accepts the order. They can
therefore use what is known at that moment: the order, the route and the
assigned rider. @tab_inputs lists the nine inputs and where the application
gets each one.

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

In the dataset, weather and traffic are recorded during the delivery, a few
minutes after the rider accepts. The application uses the conditions at the
moment the rider accepts, which is as close as a real app can get. This creates
a small difference between the training data and the live input.

=== Inputs Left Out <sec_left_out>

We left out several columns, each for a clear reason. To measure what each
column would change, we retrained the selected model with that column added and
compared the validation MAE (@fig_feature_checks).

- Rider age would lower the validation MAE by 0.74 minutes, the only large
  gain. We left it out because it is a personal trait the rider cannot change,
  and the estimate should not depend on it.
- Rider ID would let the model memorise individual riders, and it would fail
  for every new rider.
- Order type, vehicle type and day of week change the validation MAE by 0.02
  minutes or less. They add complexity without a real gain.
- OSRM drive time repeats the road distance and made the error slightly
  worse.
- Pickup time is only known after the rider collects the food, which is after
  the prediction is needed. Using it would be data leakage @kaufman2012.

#figure(
  image("../media/figures/training-feature-checks.png", width: 95%),
  caption: [Effect of adding left-out inputs],
) <fig_feature_checks>

== Data Split

Orders happen over time, and a real app predicts orders that come after the
ones it learned from. We therefore sorted the 36,416 usable orders by their
order timestamp @bergmeir2012. The oldest 70% are used for training, the next
15% for validation and the newest 15% for testing (@tab_split). Validation
orders are used to choose each model's settings and to compare models. Test
orders are used only once, after every choice is made.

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

All five models use the same pipeline: the missing-value and encoding steps
from @sec_missing, followed by the model. Each model is a scikit-learn pipeline
@pedregosa2011 saved as one file, so the application runs exactly the steps
that were trained. Every model receives the same nine inputs and returns one
number, the predicted delivery time in minutes. The models differ in how they
turn the inputs into that number. In the formulas below, $bold(x)$ is the list
of encoded inputs of an order, $y$ is its actual delivery time and $hat(y)$ is
the predicted delivery time.

=== Median Baseline

The baseline is not a trained model. It ignores the order and always gives the
same answer: the median delivery time of the training orders, which is 25
minutes. The median is the middle value when all delivery times are sorted:

$ hat(y) = "median"(y_1, dots, y_n) $

where $y_1, dots, y_n$ are the delivery times of the $n$ training orders. The
baseline is the score to beat. A model that cannot do better than always
predicting 25 minutes has not learned anything useful from the inputs.

=== Linear Regression

Linear regression gives each input a weight and adds the weighted values
together @hastie2009. Each weight shows how many minutes one unit of that input
adds or removes. For example, the road distance weight shows how many minutes
one extra kilometre adds. The traffic jam weight shows how many minutes a jam
adds compared with low traffic. The prediction is a starting value plus the sum
of these effects:

$ hat(y) = beta_0 + sum_(j=1)^p beta_j x_j $

where $x_j$ is input number $j$, $beta_j$ is its weight, $beta_0$ is the
starting value and $p$ is the number of encoded inputs. Training chooses the
weights that make the sum of squared errors $sum_i (y_i - hat(y)_i)^2$ on the
training orders as small as possible. We also tried forcing all weights to be
positive, which gave worse results. Linear regression is fast and easy to
understand, but each input always has the same effect. It cannot learn, for
example, that delivery time stops rising after 17 km, or that traffic matters
more on long routes.

=== Decision Tree

A decision tree @breiman1984 works like a flowchart. It asks a series of yes or
no questions about the order, such as "Is the traffic a jam?" or "Is the road
distance above 10 km?". Each answer leads to the next question until the order
reaches a final group, called a leaf. The prediction is the average delivery
time of the training orders in that leaf.

To build the tree, the algorithm tries every input $j$ and every threshold $t$.
It keeps the question that splits the orders into two groups with the most
similar delivery times inside each group:

$ min_(j, t) [ sum_(i in L) (y_i - overline(y)_L)^2 + sum_(i in R) (y_i - overline(y)_R)^2 ] $

where $L$ and $R$ are the orders that answer yes and no, and $overline(y)_L$
and $overline(y)_R$ are their mean delivery times. The algorithm then asks a
new question inside each group. It repeats this until the tree reaches its
maximum depth or a leaf would hold too few orders. Our tree asks at most 8
questions in a row. A tree can learn combinations of inputs that linear
regression cannot, but a single tree tends to memorise noise in the training
data.

=== Random Forest

A random forest @breiman2001 is a group of decision trees whose predictions
are averaged. Each tree is trained on a different random sample of the training
orders. At each question, it can only choose from a random subset of the
inputs. As a result, the trees differ from each other and make different
mistakes. The forest predicts the average of all the trees:

$ hat(y) = 1/B sum_(b=1)^B T_b (bold(x)) $

where $B$ is the number of trees (200 in our model) and $T_b (bold(x))$ is the
prediction of tree $b$ for the order. When many trees are averaged, their
mistakes partly cancel out. This makes the forest more accurate and more stable
than a single tree.

=== XGBoost

XGBoost @chen2016 also uses many decision trees, but it builds them one after
another. Each new tree learns from the mistakes of the trees before it. The
first prediction is a simple starting value. The first tree learns how far that
value is from the actual delivery times. The second tree learns the error that
is still left, and so on. Each new tree corrects a small part of the remaining
error:

$ hat(y)^((m)) = hat(y)^((m-1)) + eta f_m (bold(x)) $

where $hat(y)^((m))$ is the prediction after $m$ trees, $f_m (bold(x))$ is the
correction from tree $m$, and $eta$ is the learning rate. The learning rate
controls how much of each correction is used. Our model uses 300 trees and a
learning rate of 0.1, so each tree applies only 10% of its correction and the
next trees continue from there. Small steps make the model less likely to
overreact to unusual orders.

To keep the trees simple, XGBoost chooses them to minimise the training error
plus a penalty on their size @friedman2001 @chen2016:

$ sum_i l(y_i, hat(y)_i) + sum_m Omega(f_m), quad
  Omega(f) = gamma T + 1/2 lambda norm(w)^2 $

where $l$ is the error on one order, $T$ is the number of leaves in a tree, $w$
are the values in its leaves, and $gamma$ and $lambda$ control how strongly
large trees and large leaf values are penalised.

=== Choice of Models

The five models form a ladder, from the simplest possible answer to the
strongest common method for tabular data. Each step adds one idea, so the
comparison shows what each idea is worth on our data.

- The median baseline is the reference point. Without it, an error of four
  minutes has no meaning, because we cannot tell whether the inputs helped at
  all.
- Linear regression is the simplest model that uses the inputs. It shows how
  much of the delivery time a straight-line relationship can explain. The data
  analysis already suggested it would fall short, because delivery time stops
  rising after 17 km and the inputs affect each other.
- The decision tree can learn thresholds and combinations of inputs, such as a
  long route in a traffic jam. A person can read its questions. It is also the
  building block of the two ensemble models.
- The random forest averages many trees to fix the main weakness of a single
  tree, which is memorising noise.
- XGBoost builds trees that correct each other. Gradient-boosted trees are a
  standard choice for tabular data like ours, and XGBoost had the lowest
  validation error of the five in our tuning.

The ladder worked as expected. On the test orders, the error fell at every
step, from 7.30 minutes for the baseline to 4.98, 4.19, 3.93 and 3.90 minutes
(@tab_results). We selected XGBoost because it had the lowest validation error.
This choice was made on the validation orders, so the test orders played no
part in it. The application still serves all five models and ranks them for
each order, as @sec_ranking explains.

The course also covered logistic regression, support vector machines, neural
networks and K-Means clustering. We considered each one but did not train them,
for the reasons below. These reasons come from what each method is designed for
and from its known limits. We did not measure them on this dataset.

- Logistic regression is a classification model. It gives a probability to
  each of a fixed set of classes and picks the most likely one. Our target is a
  delivery time in minutes, which can take any value, so this is a regression
  problem. Linear regression is the version of the same idea that predicts a
  number, and it is already one of our five models.
- Support vector machines @cortes1995 look for the boundary with the widest
  margin between groups, and a version for regression exists. They become slow
  on large datasets, especially with curved kernels, and we train on more than
  30,000 orders. They are also sensitive to the scale of the inputs, need
  careful tuning, and are hard to explain.
- Neural networks learn patterns through layers of neurons and work best on
  images, sound and text. They need a lot of data, more computing time and
  careful tuning, and it is hard to see how they reach a prediction. On tabular
  data of this size, tree ensembles usually perform as well or better
  @grinsztajn2022.
- K-Means is an unsupervised method. It groups similar orders into clusters
  without using the delivery time, so it cannot predict the delivery time by
  itself. Our data includes the actual delivery time of every order, so a
  supervised model can learn from it directly.

=== Tuning

Each model has settings that are fixed before training, such as how deep a
tree can grow. We chose them with a grid search. Every combination of the
values below was trained on the training orders and scored on the validation
orders. We kept the combination with the lowest validation MAE. The test orders
were not used, and the random seed was fixed at 42. The settings are:

- Maximum depth: the largest number of questions a tree can ask in a row. A
  deeper tree can describe more detailed situations, but it can also learn
  noise.
- Minimum orders per leaf: the smallest number of training orders a leaf can
  hold. Larger leaves give smoother predictions, and smaller leaves give more
  detailed ones.
- Number of trees: how many trees a random forest averages, or how many
  correcting trees XGBoost adds.
- Learning rate: the share of each correction that XGBoost keeps.
- Positive weights: an option that forces every weight of linear regression to
  be zero or above.

The median baseline has no settings. The tables below list every combination we
tried, from the best validation MAE to the worst. The selected one is in bold.

==== Linear Regression

Unrestricted weights gave a validation MAE of 5.098 minutes, compared with
5.678 minutes for positive weights only (@tab_tune_linear). Some inputs shorten
the delivery. For example, a higher rider rating has a correlation of −0.34
with delivery time. A positive weight cannot express this, so the unrestricted
model is better.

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

Depth matters much more than leaf size (@tab_tune_tree). Going from depth 3 to
5 lowers the validation MAE from about 5.48 to 4.94 minutes, and depth 8 lowers
it again to 4.28. A tree of depth 3 can only separate eight groups of orders.
That is too few to describe the combinations of traffic, weather, rider and
distance. At depth 8, leaves of 20 orders are slightly better than leaves of
80. Smaller leaves allow more detailed groups, and 20 orders are still enough
for a stable average.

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

Depth again decides most of the result (@tab_tune_forest). Forests of depth 16
reach about 4.02 to 4.03 minutes, compared with 4.22 to 4.24 minutes at depth
8. A single tree this deep would learn noise, but averaging many trees cancels
most of it. The forest can therefore use deeper trees than the single decision
tree. Leaves of 5 orders are slightly better than leaves of 20. The number of
trees hardly matters, because 200 trees improve on 100 by only 0.002 minutes.
We kept 200 trees because the rule selects the lowest error, but 100 trees
would perform almost the same at half the cost.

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

Depth 5 beats depth 3 for every learning rate and number of trees
(@tab_tune_xgb). The best depth-3 model reaches 4.121 minutes, compared with
3.984 for the best depth-5 model. Deeper trees capture combinations of inputs
that shallow trees miss. The learning rate and the number of trees work
together. With a learning rate of 0.03, going from 150 to 300 trees improves
the error from 4.116 to 4.006 minutes. Small steps need many trees before the
model finishes learning. With a learning rate of 0.1, 150 and 300 trees differ
by only 0.003 minutes, so the model has already learned what it can. The
selected setting is depth 5, a learning rate of 0.1 and 300 trees.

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

Across the three tree models, depth had the largest effect. Leaf size and
learning rate came next, and the number of trees mattered least once there were
enough trees. After tuning, we retrained every model with its selected settings
on the training and validation orders together (30,953 orders). This lets the
final models learn from the most recent data before they are scored on the test
orders.

==== Checking the Tuning with Cross-Validation

Each setting above was judged on a single validation week, so a close result
could depend on that week. To check this, we repeated the tuning with 5-fold
time-series cross-validation on the 30,953 training and validation orders. The
orders stay in time order. Each fold trains on older orders and validates on
the next block of 5,158 newer orders, so no fold learns from later orders. The
score of a setting is its mean validation MAE over the five folds. We then
retrained the best setting of each model on all 30,953 orders and scored it on
the same test orders as before (@tab_cv).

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
XGBoost, it chose 150 trees instead of 300. This matches the earlier finding
that the two are almost equal at a learning rate of 0.1. That choice scored
0.014 minutes worse on the test orders, and XGBoost remained the selected
model. The error of the best settings changed by only about 0.07 to 0.10
minutes from one fold to the next. This shows that the single validation week
gave a reliable choice. Cross-validation did not improve the result and takes
five times longer, so the training workflow keeps the single validation split.
The check can be rerun with `python -m ml.scripts.check_cross_validation`.

== Evaluation

The main score is the mean absolute error (MAE), the average number of minutes
a prediction is off. We also report the root mean squared error (RMSE), which
gives more weight to large mistakes, and the coefficient of determination
$R^2$. Lower MAE and RMSE are better:

$ "MAE" = 1/n sum_(i=1)^n |hat(y)_i - y_i|, quad
  "RMSE" = sqrt(1/n sum_(i=1)^n (hat(y)_i - y_i)^2) $

$ R^2 = 1 - (sum_i (y_i - hat(y)_i)^2) / (sum_i (y_i - overline(y))^2) $

An $R^2$ of 0 means the model is no better than predicting the average, and 1
means it is perfect. To understand which inputs the models rely on, we use
permutation importance @breiman2001. We shuffle one input across the orders,
which breaks its link to the delivery time, and measure how much the validation
MAE increases:

$ I_j = "MAE"(bold(X)_("shuffled " j)) - "MAE"(bold(X)) $

Each input was shuffled five times and the increases were averaged. A larger
increase means the model relies more on that input.

== Tools and Technologies

We chose tools that let us write the data and model code once and run the same
code in training and in the application. The project uses Python for the data,
models and backend, and TypeScript for the website.

=== Machine Learning Libraries

==== scikit-learn

#logo([scikit-learn], "scikit-learn.svg")[
scikit-learn provides linear regression, the decision tree, the random forest
and the median baseline @pedregosa2011. It also provides the imputers, the
one-hot encoder, the pipelines, the grid search helpers and permutation
importance. Each trained pipeline is saved with joblib, so the application
loads the same model that was trained.
]

==== XGBoost

#logo([XGBoost], "xgboost.png", width: 4.2cm)[
XGBoost is the gradient-boosted trees library behind the best of the five
models @chen2016. It fits into a scikit-learn pipeline like the other models,
so it shares their preprocessing.
]

==== pandas and NumPy

#logo([pandas and NumPy], "pandas.svg", "numpy.svg")[
pandas and NumPy read the CSV, clean it and compute every summary in the
analysis @mckinney2010. Each stage of the data is saved as a Parquet file with
PyArrow, so later steps start from a saved and checked file.
]

==== Matplotlib

#logo([Matplotlib], "matplotlib.svg", width: 5cm)[
Matplotlib draws the charts in the notebooks @hunter2007. The same charts
appear in this report and on the technical pages of the website.
]

=== Backend Technologies

==== Python

#logo([Python], "python.svg")[
Python 3.12 runs the data workflow, notebooks, training scripts and backend.
The code that prepares the inputs for training is the same code that prepares
them for a live order.
]

==== FastAPI and Pydantic

#logo([FastAPI and Pydantic], "fastapi.svg", "pydantic.svg")[
FastAPI serves the backend API, which provides the restaurants, the
predictions of every model, the test orders and the dataset table @fastapi.
Pydantic checks each request, so an input outside the limits of the training
data is rejected before it reaches a model.
]

==== OSRM

#logo([OSRM], "osrm.png", height: 2cm)[
The Open Source Routing Machine calculates road routes and distances on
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
and the technical pages @nextjs. The Next.js server also forwards API requests,
so the site and the API share one address.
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
and the model evaluation. Each notebook keeps its findings next to the code and
charts.
]

==== pytest

#logo([pytest], "pytest.svg", height: 2.2cm)[
pytest runs the automated tests for the API, cleaning, routing, training and
the configured input limits.
]

==== Git and GitHub

#logo([Git and GitHub], "git.svg", "github.svg")[
Git is used for version control, and GitHub hosts the code. Each member works
on a branch, which is merged into the main branch through a pull request.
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

#logo([Typst], "typst.svg", width: 3.6cm)[
Typst creates this report from plain-text source files.
]
