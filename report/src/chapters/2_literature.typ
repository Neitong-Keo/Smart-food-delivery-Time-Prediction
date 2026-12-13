= LITERATURE REVIEW <ch_literature>

This chapter reviews the work our project builds on. It covers delivery time
prediction in food delivery, road routing on open map data, and two concerns
in evaluation, which are leakage and data ordered in time. The models
themselves are described in @ch_methodology.

== Delivery Time Prediction in Food Delivery

Hildebrandt and Ulmer studied arrival time estimates for restaurant meal
delivery @hildebrandt2022. They point out that the arrival time depends on
much more than the travel time. Preparation at the restaurant, the other
orders a driver serves and the state of the whole fleet all add to it, so
they learn the estimate from features that describe these factors. Zhu et al.
described how a large food delivery platform in China estimates the time from
placing an order to its delivery @zhu2020. Besides the distance, their model
uses the rider's current workload, the restaurant and the time of day. Our
project follows the same idea on a smaller scale, with inputs that describe
the order, the route and the rider.

== Road Distances from Open Map Data

Luxen and Vetter presented the Open Source Routing Machine (OSRM), a route
planner that computes shortest routes on the OpenStreetMap road network in
milliseconds @luxen2011. Because it is open source, it can be hosted locally
and queried for thousands of routes. We use it to add the road distance of
every order in the dataset and to route each live order in the application,
so the model receives the same measure in both cases.

== Leakage and Time-Ordered Evaluation

Kaufman, Rosset, Perlich and Stitelman defined leakage as the use of
information in training that would not be available when the model is used
@kaufman2012. Our dataset contains such information, for example the time the
rider picked the order up, and we leave it out. Bergmeir and Benítez showed
that, for data ordered in time, the choice of split changes the estimated
error @bergmeir2012. We use the simplest safe design, in which the validation
and test orders always come after the training orders.
