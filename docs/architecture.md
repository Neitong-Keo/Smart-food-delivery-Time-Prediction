# Project overview and architecture

The project estimates food delivery duration in minutes, first from what is known when an order is placed, then again once a rider accepts it. It has two parts: a **demo** that predicts a delivery time for a live order, and a **technical report** that explains how the model was built.

## Application architecture

- **Next.js frontend** runs on port `3600`. [Frontend source](../apps/web/src/)
  - **Demo**: `/` (landing) → `/restaurants` → `/delivery` (map) → `/predict`. The predict page lets you choose the order time and compare five checkout models for the same order. `/history` (browser-stored past predictions) and `/explore` (an illustrative route explorer that doesn't use the model) are linked from the footer.
  - **Technical**: `/technical` and seven sections in reading order: `/data`, `/eda`, `/outliers`, `/split`, `/training`, `/evaluation` and `/slides`. They share a sidebar layout in [`app/technical/layout.tsx`](../apps/web/src/app/technical/layout.tsx). Charts read precomputed JSON from [`public/report/`](../apps/web/public/report/). The dataset table reads pages from the API.
  - API, map and history access live in `src/services/`, with state in `src/hooks/`. Chart components are plain SVG in `src/components/charts/`.
- **FastAPI backend** runs on port `8600`. It exposes health, restaurants, predictions, the model list and the dataset table. Restaurants sit behind a repository. Predictions sit behind a `Predictor` interface with demo and trained-model implementations, and a `ModelRegistry` holds every model the API serves. [FastAPI application](../apps/backend/app/)
- **Map services** are called from the browser and need no keys: OpenFreeMap tiles rendered with MapLibre, Photon for address search, and OSRM for actual road routes. The map, search and pins are limited to the Bengaluru delivery area in the dataset (`DELIVERY_AREA_BOUNDS` in [`config.ts`](../apps/web/src/lib/config.ts)). [Map services](../apps/web/src/services/maps/)
- **ML workflow** lives under `apps/backend/ml/`: cleaning, data-quality validation, road route enrichment, the chronological split, training, and the report export. [ML package](../apps/backend/ml/)

## API

| Endpoint | Purpose |
| --- | --- |
| `GET /api/health` | Service health |
| `GET /api/restaurants`, `GET /api/restaurants/{id}` | Sample restaurants |
| `POST /api/predict/preview` | The exact model inputs and any range warnings |
| `POST /api/predict` | Predict with the selected model, or the one named by `model_id` |
| `POST /api/predict/compare` | Every served model's prediction for one order |
| `POST /api/predict/assigned` | Every rider-assigned model's prediction, for an order plus its `rider` |
| `GET /api/models` | Served models with their validation and test scores |
| `GET /api/models/assigned` | The same for the rider-assigned models |
| `GET /api/model` | Selected predictor, input columns, limits and summary metrics |
| `GET /api/test-orders` | A repeatable random pick of test orders, with their real delivery times |
| `GET /api/test-orders/{index}/predictions` | Every model's live prediction for one test order, and its error against the real time |
| `GET /api/dataset`, `GET /api/dataset/download` | A page of the cleaned or raw dataset, or every matching row as CSV |

## Dataset and workflow

| Repository path | Purpose |
| --- | --- |
| `apps/backend/ml/data/raw/Zomato Dataset.csv` | Source CSV from Kaggle. |
| `apps/backend/ml/data/processed/dataset.parquet` | Cleaned dataset with the `delivery_time_minutes` target and `order_timestamp` for splitting. |
| `apps/backend/ml/data/processed/dataset_with_routes.parquet` | Cleaned dataset plus the OSRM `road_distance_km` for each order. This is the training file. |
| `apps/backend/ml/data/processed/dataset_prepared.parquet` | The chronological partitions encoded with preprocessing fitted on training orders. |
| `apps/backend/ml/data/manifests/dataset.json` | Data-quality report covering row counts, rule results, nulls and schema. |
| `apps/backend/ml/artifacts/v1/` | Selected pipeline (`model.joblib`), every refitted candidate (`models/`), `manifest.json`, `metrics.json`, test predictions and the evaluation chart. `assigned/` holds the same for the rider-assigned models. Git-ignored. |
| `apps/web/public/report/` | `eda.json`, `outliers.json` and `model.json` for the technical pages. |

Run these from `apps/backend/` with the backend Python environment:

1. `python -m ml.scripts.ingest` cleans the CSV and writes the quality report.
2. `python -m ml.scripts.enrich_routes` adds the actual road distance for each order.
3. `python -m ml.scripts.prepare` exports the encoded partitions.
4. `python -m ml.scripts.train_models` trains and saves the five checkout models and the five rider-assigned models. `--stage checkout` or `--stage assigned` trains one set.
5. `python -m ml.scripts.export_report` writes the JSON for the technical pages.

The checkout models use festival status, city type, order hour and road distance, which are known when the customer orders. The rider-assigned models add rider rating, vehicle condition, other orders on the trip, weather and traffic, which are known once a rider accepts. Both lists are in [`dataset.yaml`](../apps/backend/ml/configs/dataset.yaml), with the reasons other columns are left out.

## Models and results

Five checkout models share the chronological split. Of 36,416 usable orders, 25,489 are for training, 5,464 for validation, and 5,463 for testing. Each model's settings are chosen by validation MAE. Every model is then refitted on training and validation orders and scored on the test orders.

| Model | Settings | Validation MAE | Test MAE | Test RMSE | Test R² |
| --- | --- | ---: | ---: | ---: | ---: |
| Median baseline | Training median | 7.77 | 7.30 | 9.17 | -0.01 |
| Linear Regression | Unrestricted coefficients | 6.85 | 6.62 | 8.17 | 0.20 |
| Decision Tree | Depth 8, at least 20 orders per leaf | 6.23 | 6.09 | 7.63 | 0.30 |
| Random Forest | Depth 8, at least 5 orders per leaf, 100 trees | 6.18 | 6.05 | 7.56 | 0.32 |
| **XGBoost** (selected) | Depth 3, learning rate 0.1, 150 trees | **6.16** | **6.02** | **7.54** | **0.32** |

XGBoost has the lowest validation error, so the API serves it by default. Its test MAE in Bengaluru was 5.82 minutes across 519 orders. The experimental ETA range covered 85.5% of all test orders and 43.6% of orders that took at least 40 minutes. The [evaluation page](../apps/web/src/app/technical/evaluation/page.tsx) shows the complete breakdown.

The rider-assigned models use the same split and test orders:

| Model | Settings | Validation MAE | Test MAE | Test RMSE | Test R² |
| --- | --- | ---: | ---: | ---: | ---: |
| Median baseline | Training median | 7.77 | 7.30 | 9.17 | -0.01 |
| Linear Regression | Unrestricted coefficients | 5.10 | 4.98 | 6.23 | 0.54 |
| Decision Tree | Depth 8, at least 20 orders per leaf | 4.28 | 4.19 | 5.40 | 0.65 |
| Random Forest | Depth 16, at least 5 orders per leaf, 200 trees | 4.02 | 3.93 | 5.06 | 0.69 |
| **XGBoost** (selected) | Depth 5, learning rate 0.1, 300 trees | **3.98** | **3.90** | **4.97** | **0.70** |

Adding rider age would lower validation MAE by another 0.74 minutes. It is left out so the estimate doesn't depend on a rider's personal trait.

## Status

| Status | Work |
| --- | --- |
| Completed | Dataset audit and cleaning: 45,584 rows in and out, documented in the audit notebook. |
| Completed | Road distances: 37,700 orders have an OSRM route. |
| Completed | Five checkout models trained, compared and saved. |
| Completed | Five rider-assigned models, served for the demo's **Rider assigned** panel. |
| Completed | Model serving: the API loads all saved models, checks their columns and applies the input limits. |
| Completed | Demo app with map limits, an order time picker and a model picker. |
| Completed | Technical report pages and in-app slides. |
| Open | Whether to keep `/history` and `/explore`, and which slide format to embed. See the handoff questions. |
