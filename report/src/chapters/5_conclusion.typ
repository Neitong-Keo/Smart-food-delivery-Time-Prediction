= CONCLUSION <ch_conclusion>

We built a model that predicts how long a food order will take after a rider
accepts it, and a web application that serves it. On the newest orders, which
no model had seen, XGBoost reached an MAE of 3.90 minutes, compared with 7.30
for the median baseline. The neural network was almost equal, also at 3.90 minutes.

== Completed Tasks

@tab_completed lists the work completed during the project, in the order it was
done.

#figure(
  table(
    columns: (70%, 30%),
    align: (left, center),
    table.header([*Feature*], [*Status*]),
    [*Data audit and cleaning with counted rules*], [Completed],
    [*Chronological split and median baseline*], [Completed],
    [*Exploratory analysis*], [Completed],
    [*Road distances for every order with OSRM*], [Completed],
    [*Four models trained, tuned and tested on the same split*], [Completed],
    [*Permutation importance and checks of left-out inputs*], [Completed],
    [*Web application with map, trip conditions and live estimate*], [Completed],
    [*Test orders page and technical report pages*], [Completed],
    [*Deployment with Docker, HTTPS and automatic training in CI*], [Completed],
    [*Training on real, current delivery data*], [Not Completed],
  ),
  caption: [Completed Tasks],
) <tab_completed>

== Experiences and Challenges

Writing each step as a script that reads the file from the previous step let us
work in parallel and rerun any stage when a rule changed. The main challenge
was the distance. The dataset only has coordinates, so we ran an OSRM server to
add the road distance of every order. In total, 7,884 orders were lost because
they had no usable route. The second challenge was choosing the inputs. Rider
age would have lowered the error by 0.74 minutes, but we left it out because it
is a personal trait. We also left out pickup time because it is only known
after the prediction is needed.

== Limitations <sec_limitations>

- The delivery points look generated or shifted, and the source does not
  explain how delivery times were recorded. The orders cover only eight weeks
  in 2022.
- Weather and traffic were recorded during the delivery, while the application
  uses the conditions when the rider accepts.
- Orders of 40 minutes or more are underestimated by about five minutes.
- The restaurants in the application use real Bengaluru coordinates from the
  dataset, but their names, cuisines and ratings are examples.

== Future Works

- Add more useful inputs, such as restaurant preparation time, live traffic
  along the route and the number of free riders nearby.
- Reduce the error on long deliveries, for example by giving long orders more
  weight in training or by predicting a range of likely times (quantiles)
  instead of only the mean.
- Train on recent orders from a real service in one city, such as Phnom Penh,
  with measured pickup and arrival times.
