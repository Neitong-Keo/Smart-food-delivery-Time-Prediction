"""Check that training with nullable Parquet columns produces a serving-compatible model."""

import joblib
import numpy as np
import pandas as pd

from app.schemas.prediction import AssignedRider
from app.services.prediction.features import DeliveryFeatures
from app.services.prediction.model import MODEL_INPUT_DTYPES, TrainedModelPredictor
from ml.evaluate import evaluate_eta_range
from ml.manifest import load_dataset_config
from ml.model_training import fit_models

# The assigned rider and conditions, the same for every synthetic order.
RIDER_COLUMNS = {
    "Delivery_person_Ratings": 4.6,
    "Vehicle_condition": 1,
    "multiple_deliveries": 1,
    "Weather_conditions": "sunny",
    "Road_traffic_density": "medium",
}


def test_eta_range_counts_orders_on_the_bounds_and_misses_on_each_side() -> None:
    errors = np.array([-2.5, 4.5])
    predicted = np.array([20.0, 20.0, 20.0, 1.0, 35.0])
    actual = np.array([17.0, 24.0, 25.0, 1.0, 40.0])
    bengaluru = np.array([True, False, True, False, False])

    summary = evaluate_eta_range(errors, actual, predicted, bengaluru)

    np.testing.assert_allclose([summary["lower_offset_minutes"], summary["upper_offset_minutes"]], [-1.8, 3.8])
    assert summary["coverage"]["all"] == {
        "orders": 5, "covered": 2, "early": 1, "late": 2, "mean_width_minutes": 5.6,
    }
    assert summary["coverage"]["bengaluru"]["covered"] == 0
    assert summary["coverage"]["long_deliveries"]["late"] == 1


def test_winning_pipeline_can_score_an_app_order(tmp_path) -> None:
    config = load_dataset_config()
    serving = config["serving"]
    features = serving["model_features"]
    target = config["schema"]["target_column"]
    distances = np.tile([2.0, 5.0, 9.0, 13.0], 60)
    records = pd.DataFrame({
        "Type_of_order": "meal",
        "Festival": "no",
        "City": ["Urban", pd.NA, "Urban", "Metropolitan"] * 60,
        "order_hour": 19,
        "order_day_of_week": 3,
        "road_distance_km": distances,
        "order_timestamp": pd.date_range("2022-03-01", periods=len(distances), freq="h"),
        target: 10.0 + 2.0 * distances,
        **RIDER_COLUMNS,
    }).astype({feature: MODEL_INPUT_DTYPES[feature] for feature in features})
    records.loc[0, "road_distance_km"] = pd.NA
    records.loc[1, "road_distance_km"] = 50.0

    result = fit_models(records, features, target, serving["blocked_road_distance_km"])
    report, test_predictions = result.report, result.test_predictions

    assert set(report["validation"]) == {
        "Median baseline", "Linear Regression", "Decision Tree", "Random Forest", "XGBoost"
    }
    assert report["rows_missing_road_distance"] == 1
    assert report["rows_outside_road_distance_limits"] == 1
    assert report["split"]["Test"]["Rows"] == len(test_predictions)
    assert report["test"]["mae"] < report["validation"]["Median baseline"]["mae"]
    rider = AssignedRider(rating=4.6, vehicle_condition=1, extra_deliveries=1, weather="sunny", traffic="medium")
    order = DeliveryFeatures("buffet", True, "Semi-Urban", 19, 3, 5.0, None, rider)
    for model_id, pipeline in [("model", result.selected), *result.pipelines.items()]:
        path = tmp_path / f"{model_id}.joblib"
        joblib.dump(pipeline, path)
        predictor = TrainedModelPredictor(path)

        assert predictor.status == "live"
        assert 10 <= predictor.predict(order) <= 40


def test_every_candidate_is_refitted_and_scored_on_the_test_orders() -> None:
    config = load_dataset_config()
    serving = config["serving"]
    features = serving["model_features"]
    target = config["schema"]["target_column"]
    distances = np.tile([2.0, 5.0, 9.0, 13.0], 60)
    records = pd.DataFrame({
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

    result = fit_models(records, features, target, serving["blocked_road_distance_km"])
    report = result.report

    assert set(result.pipelines) == set(report["models"]) == {
        "median", "linear_regression", "decision_tree", "random_forest", "xgboost"
    }
    assert [model_id for model_id, model in report["models"].items() if model["selected"]] == [
        report["selected_model_id"]
    ]
    assert result.pipelines[report["selected_model_id"]] is result.selected
    assert report["models"][report["selected_model_id"]]["test"] == report["test"]
    for model_id, model in report["models"].items():
        assert set(model["test"]) == {"mae", "rmse", "r2", "mean_signed_error_minutes"}
        assert model["validation"] == report["validation"][model["name"]]
        assert f"predicted_{model_id}" in result.test_predictions
    # The baseline predicts the same median for every order.
    assert result.test_predictions["predicted_median"].nunique() == 1
    assert "validation_feature_importance_mae_increase" not in report["models"]["median"]
