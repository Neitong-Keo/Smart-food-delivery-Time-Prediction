"""Check the time-series cross-validation used to test the tuning."""

import numpy as np
import pandas as pd
from sklearn.model_selection import TimeSeriesSplit

from app.services.prediction.model import MODEL_INPUT_DTYPES
from ml.cross_validation import compare_with_training, cross_validate_tuning
from ml.manifest import load_dataset_config
from ml.model_training import LINEAR_REGRESSION, MEDIAN_BASELINE

RIDER_COLUMNS = {
    "Delivery_person_Ratings": 4.6,
    "Vehicle_condition": 1,
    "multiple_deliveries": 1,
    "Weather_conditions": "sunny",
    "Road_traffic_density": "medium",
}


def _orders(target: str, features: list[str]) -> pd.DataFrame:
    distances = np.tile([2.0, 5.0, 9.0, 13.0], 60)
    return pd.DataFrame({
        "Type_of_order": "meal",
        "Festival": "no",
        "City": "Urban",
        "order_hour": 19,
        "order_day_of_week": 3,
        "road_distance_km": distances,
        "order_timestamp": pd.date_range("2022-03-01", periods=len(distances), freq="h"),
        target: 10.0 + 2.0 * distances,
        **RIDER_COLUMNS,
    }).astype({feature: MODEL_INPUT_DTYPES[feature] for feature in features})


def test_every_fold_validates_on_newer_orders_than_it_trains_on() -> None:
    for fit_rows, validation_rows in TimeSeriesSplit(n_splits=5).split(np.arange(100)):
        assert fit_rows.max() < validation_rows.min()


def test_cross_validation_scores_every_setting_and_compares_with_training() -> None:
    config = load_dataset_config()
    serving = config["serving"]
    features = serving["model_features"]
    target = config["schema"]["target_column"]

    cv = cross_validate_tuning(
        _orders(target, features),
        features,
        target,
        serving["blocked_road_distance_km"],
        candidates=(MEDIAN_BASELINE, LINEAR_REGRESSION),
        n_splits=3,
    )

    assert cv["n_splits"] == 3 and len(cv["folds"]) == 3
    assert cv["selected_model_id"] == "linear_regression"
    linear = cv["models"]["linear_regression"]
    assert len(linear["trials"]) == 2
    assert all(len(trial["fold_mae"]) == 3 for trial in linear["trials"])
    assert linear["test"]["mae"] < cv["models"]["median"]["test"]["mae"]

    manifest = {
        "models": {
            "median": {"parameters": {"strategy": "median"}, "test": {"mae": 9.0}},
            "linear_regression": {"parameters": {"positive": True}, "test": {"mae": 1.0}},
        }
    }
    rows = {row["model_id"]: row for row in compare_with_training(cv, manifest)}
    assert rows["median"]["same_parameters"]
    assert rows["linear_regression"]["same_parameters"] == (linear["parameters"] == {"positive": True})
