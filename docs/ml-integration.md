# Connecting the trained model

The app returns **demo predictions** until a trained model is connected. The API already loads and serves a fitted scikit-learn pipeline, and the frontend needs no changes.

## How a prediction flows

```text
Map route (OSRM) -> Next.js -> POST /api/predict -> build_delivery_features() -> Predictor.predict()
                                                                                  |- DemoPredictor
                                                                                  '- TrainedModelPredictor
```

| File | Responsibility |
| --- | --- |
| [`app/schemas/prediction.py`](../apps/backend/app/schemas/prediction.py) | API request and response contract |
| [`app/services/prediction/features.py`](../apps/backend/app/services/prediction/features.py) | Maps a request onto the model's columns |
| [`app/services/prediction/assessment.py`](../apps/backend/app/services/prediction/assessment.py) | Warns about or blocks out-of-range orders |
| [`app/services/prediction/model.py`](../apps/backend/app/services/prediction/model.py) | Loads and runs the saved pipeline |
| [`ml/routes.py`](../apps/backend/ml/routes.py) | Adds actual road distances to the training data |
| [`ml/configs/dataset.yaml`](../apps/backend/ml/configs/dataset.yaml) | Model columns and input limits, under `serving` |

## Model inputs

The model must train on the same measure it receives in the app. The Kaggle dataset has coordinates but no road distance, so `ml.scripts.enrich_routes` requests the actual route for each order.

| Model column | Kaggle source | In the app | Values |
| --- | --- | --- | --- |
| `Festival` | `Festival` | Festival checkbox | `yes`, `no` |
| `City` | `City` | `city_type` on the restaurant | `Metropolitan`, `Urban`, `Semi-Urban` |
| `order_hour` | `Time_Orderd` | Order time in the restaurant's time zone | 0 to 23 |
| `road_distance_km` | OSRM route between the restaurant and delivery coordinates | OSRM route between the restaurant and the customer's pin | Kilometers along the road |

Training and the app use OSRM's driving profile and reject points more than 500 m from a road. The route-by-route enrichment and the app prefer an alternative without a ferry when available. The optional `--table` enrichment batches nearby trips and uses fastest-route distances without step details.

Order type, weekday, and estimated drive time made negligible differences in the validation comparisons. The [EDA notebook](../apps/backend/ml/notebooks/03_exploratory_analysis.ipynb) shows the feature comparisons and the four-input selection.

### Rider-assigned inputs

A second set of models, configured under `serving.assigned_model_features`, updates the estimate once a rider accepts the order. They use the four checkout columns plus:

| Model column | In the app (`rider` in the request) | Values |
| --- | --- | --- |
| `Delivery_person_Ratings` | `rating` | 1 to 5 |
| `Vehicle_condition` | `vehicle_condition` | 0 to 3 |
| `multiple_deliveries` | `extra_deliveries`: other orders on the same trip | 0 to 3 |
| `Weather_conditions` | `weather` | `sunny`, `cloudy`, `windy`, `fog`, `sandstorms`, `stormy` |
| `Road_traffic_density` | `traffic` | `low`, `medium`, `high`, `jam` |

Weather and traffic are described on Kaggle as measured during delivery. The app treats them as the conditions when the rider accepts, which is the closest a real app can get.

These Kaggle columns are deliberately not inputs to either set. `ml.scripts.export_report` measures what adding each one would change, and the training page shows the result.

- **Rider age** would lower validation MAE by 0.74 minutes. It is a personal trait the rider can't change, so it stays out.
- **Rider ID** would memorize riders in the data and fail for every new rider.
- **Vehicle type, order type, and weekday** change validation MAE by 0.02 minutes or less.
- **OSRM drive time** repeats the road distance.
- **Pickup time** happens after the rider is assigned.

## Train and connect the model

### 1. Prepare the data

Follow [Prepare the training data](../README.md#prepare-the-training-data). Model training reads `ml/data/processed/dataset_with_routes.parquet` and fits preprocessing inside each pipeline. The prepared export `ml/data/processed/dataset_prepared.parquet` provides the encoded partitions for analysis or training outside that workflow.

### 2. Train and save a pipeline

Run this from `apps/backend`:

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-training.txt -c model-constraints.txt
.\.venv\Scripts\python.exe -m ml.scripts.train_models
```

The trainer uses orders with usable road distances inside the app's supported delivery range. It compares the Median baseline, Linear Regression, Decision Tree, Random Forest, and XGBoost on the same chronological split. The regressor with the lowest validation MAE becomes the default. The trainer refits each model with its best settings on training and validation orders and scores it on the newest test orders. Each saved pipeline includes category encoding and missing-value handling.

| File in `ml/artifacts/v1/` | Contents |
| --- | --- |
| `model.joblib` | The selected model. The API uses it when a request doesn't name a model. |
| `models/<id>.joblib` | One pipeline per model. The API loads each one at startup. |
| `manifest.json` | Split dates and sizes, tuning results, and `models.<id>` with each model's settings, validation and test scores, and feature importance |
| `metrics.json` | The selected model's summary scores, for `GET /api/model` |
| `test_predictions.csv` | Actual minutes and `predicted_<id>` for every test order |
| `evaluation.png` | Actual against predicted, and the error histogram, for the selected model |

The trainer then repeats this for the rider-assigned inputs and writes the same files to `ml/artifacts/v1/assigned/`. Pass `--stage checkout` or `--stage assigned` to train only one set. The API reads the assigned models from `ASSIGNED_MODEL_DIR`, which defaults to that folder.

After training, run `python -m ml.scripts.export_report` to refresh the technical pages' data in `apps/web/public/report/`. It requires both sets, trained on the same data and split.

#### Evaluation on the Zomato dataset

The run used OSRM Table distances for the Kaggle coordinates. Of 45,584 cleaned orders, 37,700 had a usable road route. The 40 km app limit excluded 86 more and invalid or missing timestamps excluded another 1,198. The chronological split had 25,489 training orders, 5,464 validation orders, and 5,463 test orders.

| Validation model | MAE (min) | RMSE (min) | R² |
| --- | ---: | ---: | ---: |
| Median baseline | 7.77 | 9.71 | -0.021 |
| Linear Regression | 6.85 | 8.44 | 0.229 |
| Decision Tree | 6.23 | 7.81 | 0.339 |
| Random Forest | 6.18 | 7.74 | 0.351 |
| XGBoost | 6.16 | 7.71 | 0.357 |

XGBoost won with 150 trees, depth 3, and a learning rate of 0.1. After refitting, its test MAE was **6.02 minutes**, RMSE was **7.54 minutes**, and R² was **0.319**. Shuffling order hour on validation increased MAE the most, by 1.06 minutes. On test orders that took more than 35 minutes, the model underestimated by 9.93 minutes on average.

Every model is refitted and scored on the same test orders:

| Test model | MAE (min) | RMSE (min) | R² | Mean signed error (min) |
| --- | ---: | ---: | ---: | ---: |
| Median baseline | 7.30 | 9.17 | -0.008 | -0.81 |
| Linear Regression | 6.62 | 8.17 | 0.201 | +0.31 |
| Decision Tree | 6.09 | 7.63 | 0.303 | +0.12 |
| Random Forest | 6.05 | 7.56 | 0.316 | +0.12 |
| XGBoost | 6.02 | 7.54 | 0.319 | +0.11 |

The dataset's `BANGRES` identifier marks 519 Bengaluru test orders. XGBoost averaged 5.82 minutes of absolute error on those orders. For the experimental ETA range, the 10th and 90th percentiles of validation residuals set the offsets around the selected model's point estimate. After applying the offsets to test predictions and rounding outward to whole minutes, the range covered 85.5% of all test orders, 85.9% of Bengaluru orders and 43.6% of orders lasting 40 minutes or more. The demo displays a point estimate. See [Before presenting model results](#before-presenting-model-results) for the dataset's location limitations.

### 3. Start the API in model mode

```powershell
Set-Location apps/backend
$env:PREDICTION_MODE = "model"
.\.venv\Scripts\python.exe -m uvicorn app.main:app --port 8600
```

### 4. Confirm it is live

Open [http://localhost:8600/api/model](http://localhost:8600/api/model). `model_status` should be `live`. If it is `unavailable`, `detail` explains why. Then run `python -m pytest` from `apps/backend` to confirm the configured limits match the data.

Only load `model.joblib` files from a source you trust, because loading one can run code.

## API contract

**Request:** `POST /api/predict` or `POST /api/predict/preview`

```json
{
  "restaurant_id": "restaurant_001",
  "restaurant_latitude": 12.972532,
  "restaurant_longitude": 77.608179,
  "delivery_latitude": 12.992532,
  "delivery_longitude": 77.628179,
  "road_distance_km": 4.6892,
  "route_duration_minutes": 7.47,
  "is_festival": false,
  "order_placed_at": "2026-11-23T19:00:00+05:30"
}
```

`road_distance_km` is required.

**Response:** `POST /api/predict`

```json
{
  "predicted_delivery_time_minutes": 16,
  "model_status": "demo",
  "warnings": []
}
```

`model_status` is `demo` or `live`. The interface labels every `demo` result. An order outside the blocked limits returns HTTP 422 with a message for the customer.

Add `"model_id": "decision_tree"` to predict with a specific model. The response names the model in `model_id` and `model_name`. An unknown id returns HTTP 422. `GET /api/models` lists the served IDs.

**Response:** `POST /api/predict/compare` takes the same request and returns every model's prediction:

```json
{
  "model_status": "live",
  "selected_model_id": "xgboost",
  "predictions": [
    { "model_id": "median", "model_name": "Median baseline", "selected": false, "predicted_delivery_time_minutes": 25, "detail": null, "test_mae": 7.3 },
    { "model_id": "linear_regression", "model_name": "Linear Regression", "selected": false, "predicted_delivery_time_minutes": 24, "detail": null, "test_mae": 6.62 },
    { "model_id": "decision_tree", "model_name": "Decision Tree", "selected": false, "predicted_delivery_time_minutes": 27, "detail": null, "test_mae": 6.09 },
    { "model_id": "random_forest", "model_name": "Random Forest", "selected": false, "predicted_delivery_time_minutes": 27, "detail": null, "test_mae": 6.05 },
    { "model_id": "xgboost", "model_name": "XGBoost", "selected": true, "predicted_delivery_time_minutes": 27, "detail": null, "test_mae": 6.02 }
  ],
  "warnings": []
}
```

Each prediction also has `similar_mae`: the model's mean absolute error on the 300 test orders most like this one, and the response gives that count in `similar_orders`. Numbers count by their difference (3 km of road distance, 2 hours, 0.3 rating points, one vehicle score or extra order equals one unit), and each different category adds one. The demo ranks models by it, so the ranking follows the order. It needs `test_predictions.csv` beside the models, with the model inputs, which training writes; without it both fields are null.

A model that couldn't load has a null prediction and a `detail`. The request fails with HTTP 503 only when no model can predict. In demo mode, both endpoints serve a single `demo` model.

**Rider assigned:** `POST /api/predict/assigned` takes the same request plus a `rider` and returns the same shape from the rider-assigned models. Without `rider` it returns HTTP 422. `GET /api/models/assigned` lists those models.

```json
"rider": { "rating": 4.7, "vehicle_condition": 1, "extra_deliveries": 1, "weather": "sunny", "traffic": "low" }
```

**Test orders:** the same `test_predictions.csv` backs the app's **Test orders** page, which checks the models against real delivery times. Both endpoints take `stage=checkout` or `stage=assigned` (the default).

- `GET /api/test-orders?count=12&seed=0` returns a random pick of test orders with every input recorded (5,136 of the 5,463). The same seed returns the same orders.
- `GET /api/test-orders/{index}/predictions` runs every model on that order now, from the saved pipelines, and returns each `predicted_minutes` (unrounded) and `error_minutes`: predicted minus real, so positive means the model said longer. The predictions match the ones training recorded in the CSV.

Without the CSV, as in demo mode, both return HTTP 503.

## Input limits

Limits live under `serving` in [`dataset.yaml`](../apps/backend/ml/configs/dataset.yaml).

| Setting | Current value | Effect |
| --- | --- | --- |
| `training_road_distance_km` | 1.49 to 39.51 km | Warns outside this range |
| `blocked_road_distance_km` | 0.1 to 40 km | Declines to predict outside this range |
| `supported_order_hours` | 8 AM to midnight | Warns at other hours |
| `max_point_to_road_m` | 500 m | Treats a farther point as having no road route |

The road distance range is from the orders used to fit the final pipeline. If you retrain with a new dataset, copy `training_road_distance_km` from the new training manifest into `dataset.yaml`. Backend tests verify the range and configured order hours against the prepared data.

## Run a local OSRM server

A local server is faster than the public one and avoids putting bulk load on a shared service. The dataset covers India, so download the [India extract from Geofabrik](https://download.geofabrik.de/asia/india-latest.osm.pbf) into an empty folder. Processing it needs several gigabytes of disk and memory. From that folder:

```powershell
docker run -t -v "${PWD}:/data" ghcr.io/project-osrm/osrm-backend osrm-extract -p /opt/car.lua /data/india-latest.osm.pbf
docker run -t -v "${PWD}:/data" ghcr.io/project-osrm/osrm-backend osrm-partition /data/india-latest.osrm
docker run -t -v "${PWD}:/data" ghcr.io/project-osrm/osrm-backend osrm-customize /data/india-latest.osrm
docker run -t -i -p 5000:5000 -v "${PWD}:/data" ghcr.io/project-osrm/osrm-backend osrm-routed --algorithm mld /data/india-latest.osrm
```

## Before presenting model results

- **Some rows have no usable road route.** In the Kaggle preview, 5 of 47 valid rows were more than 500 m from a road. Report how many rows the enrichment step kept.
- **Kaggle's delivery points look generated or shifted.** In 41,513 of 41,944 rows with usable coordinate pairs, the delivery point was offset by nearly the same positive amount in latitude and longitude. OSRM measures a mapped route between those points. The source does not establish how the locations or delivery times were recorded.
- **The sample catalog uses Bengaluru restaurant coordinates from Zomato rows with usable routes.** Restaurant names, cuisines, and ratings are examples. Validation metrics cover the dataset's held-out orders across Indian cities.

## Changing the features

1. Add the column to `serving.model_features` (checkout) or `serving.assigned_model_features` (rider assigned), and to `SUPPORTED_MODEL_COLUMNS`.
2. Add it to `PredictionRequest` (or `AssignedRider`), `DeliveryFeatures`, and `to_model_input()`.
3. Add its pandas type to `MODEL_INPUT_DTYPES` in `model.py`.
4. Add it to [`types/prediction.ts`](../apps/web/src/types/prediction.ts) and [`prediction-request.ts`](../apps/web/src/lib/prediction-request.ts).
