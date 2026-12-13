= LITERATURE REVIEW <ch_literature>

This chapter reviews the work our project builds on. It covers delivery time
prediction, road routing on open map data, and two evaluation concerns: data
leakage and data ordered in time. The models themselves are described in
@ch_methodology.

== Delivery Time Prediction in Food Delivery

Hildebrandt and Ulmer studied arrival time estimates for restaurant meal
delivery @hildebrandt2022. They explain that arrival time depends on more than
travel time. Restaurant preparation, other orders assigned to the driver and
the state of the whole fleet all affect it. They therefore learn the estimate
from features that describe these factors. Zhu et al. describe how a large food
delivery platform in China estimates the time from order to delivery @zhu2020.
Besides distance, their model uses rider workload, restaurant information and
time of day. Our project uses a similar idea on a smaller scale, with inputs
that describe the order, route and rider.

== Road Distances from Open Map Data

Luxen and Vetter introduced the Open Source Routing Machine (OSRM), which finds
shortest routes on OpenStreetMap road data in milliseconds @luxen2011. It is
open source, so it can run locally and answer thousands of route requests. We
use OSRM to calculate the road distance of every order in the dataset and to
route each new order in the application. The model therefore receives the same
type of distance in training and in prediction.

== Leakage and Time-Ordered Evaluation

Kaufman, Rosset, Perlich and Stitelman define data leakage as using information
during training that would not be available when the model is used
@kaufman2012. Our dataset contains such information, for example the time the
rider picked up the order, so we leave it out. Bergmeir and Benítez show that
for data ordered in time, the way the data is split changes the estimated error
@bergmeir2012. We use the simplest safe design: validation and test orders
always come after training orders.
