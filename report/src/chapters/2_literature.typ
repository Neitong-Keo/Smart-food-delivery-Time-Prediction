= LITERATURE REVIEW <ch_literature>

This chapter reviews the work our project is built on: delivery time
prediction in food delivery @hildebrandt2022 @zhu2020, road routing on open
map data @luxen2011, the three tree-based learners we use @breiman1984
@breiman2001 @chen2016, and two evaluation concerns, leakage and time-ordered
data @kaufman2012 @bergmeir2012.

== Delivery Time Prediction in Food Delivery

Hildebrandt and Ulmer studied arrival time estimates for restaurant meal
delivery @hildebrandt2022. They point out that the arrival time depends on far
more than the travel time: preparation at the restaurant, the other orders a
driver serves and the state of the whole fleet all add to it. Instead of a
fixed rule, they learn the estimate with supervised learning from features
that describe these factors. Zhu et al. described how a large food delivery
platform in China estimates the order fulfilment cycle time, the time from
placing an order to its delivery @zhu2020. Besides the distance, their model
uses features that describe the rider's current workload, the restaurant and
the time of day. Our project
follows the same idea on a smaller scale: the inputs describe the order, the
route and the rider who accepted it, not the distance alone.

== Road Distances from Open Map Data

Luxen and Vetter presented the Open Source Routing Machine (OSRM), a route
planner that computes shortest and fastest routes on the OpenStreetMap road
network in milliseconds @luxen2011. Because it is open source and runs on open
data, it can be hosted locally and queried for thousands of routes. We use
OSRM twice: once offline, to add the road distance of every order in the
dataset, and once in the application, to measure the route of a live order. In
both cases the same driving profile is used, so the model receives the same
measure in the app as in training.

== Decision Trees

Breiman, Friedman, Olshen and Stone introduced Classification and Regression
Trees (CART) @breiman1984. A regression tree splits the data again and again
on the input and threshold that most reduce the squared error, and predicts
the mean of the training targets in each final leaf. Trees handle mixed
inputs, need no scaling and capture interactions, such as traffic mattering
more on long routes, but a single deep tree overfits. Its depth and the
minimum number of orders per leaf control this, and both are tuned in our
project.

== Random Forests

Breiman later showed that averaging many trees, each grown on a bootstrap
sample of the data and choosing among a random subset of inputs at each
split, reduces the variance of a single tree without increasing its bias
@breiman2001. The same paper introduced permutation importance: shuffle one
input and measure how much the error grows. We use a random forest as one of
our models and permutation importance to explain all of them.

== Gradient Boosting and XGBoost

Friedman described gradient boosting, which builds trees one after another,
each fitted to the errors left by the trees before it, and adds them with a
small learning rate @friedman2001. Chen and Guestrin made the method fast and
regularised in XGBoost, which adds a penalty on the size of each tree and uses
second-order information about the loss @chen2016. Gradient-boosted trees are a
standard choice for tabular data such as ours, and XGBoost had the lowest
validation error of our five models.

== Leakage and Time-Ordered Evaluation

Kaufman, Rosset, Perlich and Stitelman defined leakage as the use of
information in training that would not be available when the model is used,
and showed how it produces models that score well and fail in practice
@kaufman2012. Our dataset contains such information, for example the time the
rider picked the order up, which is only known after the prediction is
needed; we leave it out. Bergmeir and Benítez studied how to evaluate
predictors on data ordered in time and showed that the choice of split changes
the estimated error @bergmeir2012. We keep the simplest safe design: the
validation and test orders always come after the training orders.

== Summary and Positioning

Our project combines these results rather than extending any one of them.
From the delivery literature @hildebrandt2022 @zhu2020 we take the choice of
inputs; from OSRM @luxen2011 the road distance; from CART @breiman1984,
random forests @breiman2001 and XGBoost @chen2016 the models; and from the work
on leakage @kaufman2012 and time-ordered evaluation @bergmeir2012 the rules for
measuring them. The contribution is an honest end-to-end pipeline, from a
public dataset to a deployed application, in which the model sees the same
inputs in training as it does for a live order.
