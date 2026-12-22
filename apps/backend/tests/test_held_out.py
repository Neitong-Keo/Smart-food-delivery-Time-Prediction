import json
from pathlib import Path

import joblib
import pandas as pd
import pytest
from sklearn.linear_model import LinearRegression

from app.services.prediction.held_out import HeldOutOrders
from app.services.prediction.model import MODEL_INPUT_DTYPES
from ml.pipeline import build_training_pipeline
from tests.test_predictions import LIMITS, client, model_client_for, save_pipeline

COLUMNS = list(LIMITS.model_features)


def _write(path: Path) -> Path:
    # Model "a" is exact in Metropolitan orders and 10 min off in Urban ones; "b" is the reverse.
    rows = []
    for city, a_error, b_error in (("Metropolitan", 0, 4), ("Urban", 10, 1)):
        for distance in range(5, 25):
            rows.append({
                "City": city,
                "road_distance_km": float(distance),
                "actual_minutes": 30.0,
                "predicted_a": 30.0 + a_error,
                "predicted_b": 30.0 - b_error,
            })
    pd.DataFrame(rows).to_csv(path, index=False)
    return path


def test_ranking_follows_the_order(tmp_path, monkeypatch):
    monkeypatch.setattr("app.services.prediction.held_out.SIMILAR_ORDERS", 10)
    held_out = HeldOutOrders.load(_write(tmp_path / "test_predictions.csv"), ["City", "road_distance_km"], ["a", "b"])
    assert held_out is not None

    metro, count = held_out.similar_mae({"City": "Metropolitan", "road_distance_km": 10.0})
    urban, _ = held_out.similar_mae({"City": "Urban", "road_distance_km": 10.0})

    assert count == 10
    assert metro["a"] < metro["b"]
    assert urban["b"] < urban["a"]


def test_nearest_orders_are_used_first(tmp_path, monkeypatch):
    # The 3 nearest are Urban orders 9 to 11 km; a Metropolitan order at 10 km counts as 3 km away.
    monkeypatch.setattr("app.services.prediction.held_out.SIMILAR_ORDERS", 3)
    held_out = HeldOutOrders.load(_write(tmp_path / "test_predictions.csv"), ["City", "road_distance_km"], ["a", "b"])

    errors, count = held_out.similar_mae({"City": "Urban", "road_distance_km": 10.0})

    assert count == 3
    assert errors == {"a": 10.0, "b": 1.0}


def test_missing_inputs_disable_it(tmp_path):
    path = _write(tmp_path / "test_predictions.csv")
    assert HeldOutOrders.load(path, ["City", "Weather_conditions"], ["a"]) is None
    assert HeldOutOrders.load(tmp_path / "missing.csv", ["City"], ["a"]) is None


def _write_test_orders(directory: Path) -> None:
    rows = [
        {
            "order_timestamp": f"2022-04-0{day}T{hour:02d}:30:00",
            "Festival": "no",
            "City": "Metropolitan" if day % 2 else "Urban",
            "order_hour": hour,
            "road_distance_km": 3.0 + day * 2.5,
            "Delivery_person_Ratings": 4.5,
            "Vehicle_condition": 1,
            "multiple_deliveries": 1.0,
            "Weather_conditions": "sunny",
            "Road_traffic_density": "jam" if day > 4 else "low",
            "actual_minutes": 20.0 + day,
            "predicted_median": 25.0,
            "predicted_xgboost": 21.0 + day,
        }
        for day, hour in zip(range(1, 9), (9, 11, 13, 15, 17, 19, 21, 22), strict=True)
    ]
    rows[3]["multiple_deliveries"] = None  # an order with an input missing
    directory.mkdir(parents=True, exist_ok=True)
    pd.DataFrame(rows).to_csv(directory / "test_predictions.csv", index=False)


@pytest.fixture
def trained_client(tmp_path: Path):
    """A model-mode app serving a median and a selected XGBoost model, with test orders."""
    _write_test_orders(tmp_path)
    save_pipeline(tmp_path / "models" / "median.joblib", scale=0.5)
    save_pipeline(tmp_path / "models" / "xgboost.joblib")
    model_path = save_pipeline(tmp_path / "model.joblib")
    manifest = {"selected_model_id": "xgboost", "features": COLUMNS}
    (tmp_path / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
    return model_client_for(model_path), tmp_path


def test_every_test_order_is_listed_in_pages(trained_client) -> None:
    model_client, _ = trained_client

    first = model_client.get("/api/test-orders", params={"page_size": 5}).json()
    second = model_client.get("/api/test-orders", params={"page_size": 5, "page": 2}).json()

    assert first["test_orders"] == first["matched_orders"] == 8
    assert first["page_count"] == 2
    assert [order["index"] for order in first["orders"] + second["orders"]] == list(range(8))
    order = first["orders"][0]
    assert set(order["inputs"]) == set(COLUMNS)
    assert order["placed_at"] == "2022-04-01T09:30:00"
    assert order["inputs"]["multiple_deliveries"] == 1


def test_test_orders_can_be_searched(trained_client) -> None:
    model_client, _ = trained_client

    body = model_client.get("/api/test-orders", params={"search": "JAM"}).json()

    assert body["matched_orders"] == 4
    assert {order["inputs"]["Road_traffic_density"] for order in body["orders"]} == {"jam"}


def test_test_order_predictions_are_live_and_checked_against_the_real_time(trained_client) -> None:
    model_client, directory = trained_client

    body = model_client.get("/api/test-orders/5/predictions").json()

    assert body["model_status"] == "live"
    assert body["order"]["actual_minutes"] == 26.0
    assert [p["model_id"] for p in body["predictions"]] == ["median", "xgboost"]
    # The prediction comes from the saved pipeline now, not from the recorded CSV.
    pipeline = joblib.load(directory / "model.joblib")
    frame = pd.DataFrame([body["order"]["inputs"]])[COLUMNS].astype(
        {column: MODEL_INPUT_DTYPES[column] for column in COLUMNS}
    )
    selected = next(p for p in body["predictions"] if p["selected"])
    assert selected["predicted_minutes"] == pytest.approx(float(pipeline.predict(frame)[0]))
    for prediction in body["predictions"]:
        assert prediction["error_minutes"] == pytest.approx(prediction["predicted_minutes"] - 26.0)


def test_an_order_with_a_missing_input_is_still_predicted(trained_client) -> None:
    _, directory = trained_client
    # The real training pipeline fills in missing values; the throwaway one doesn't.
    orders = pd.read_csv(directory / "test_predictions.csv")
    inputs = orders[COLUMNS].astype({column: MODEL_INPUT_DTYPES[column] for column in COLUMNS})
    pipeline = build_training_pipeline(COLUMNS, LinearRegression()).fit(inputs, orders["actual_minutes"])
    for file in ("model.joblib", "models/median.joblib"):
        joblib.dump(pipeline, directory / file)
    model_client = model_client_for(directory / "model.joblib")

    body = model_client.get("/api/test-orders/3/predictions").json()

    assert body["order"]["inputs"]["multiple_deliveries"] is None
    assert all(prediction["predicted_minutes"] is not None for prediction in body["predictions"])


def test_features_mark_the_model_inputs(trained_client) -> None:
    model_client, _ = trained_client

    features = model_client.get("/api/test-orders/5/predictions").json()["features"]

    assert {feature["name"] for feature in features if feature["model_input"]} == set(COLUMNS)


def test_unknown_test_orders_are_not_found(trained_client) -> None:
    model_client, _ = trained_client

    assert model_client.get("/api/test-orders/99/predictions").status_code == 404


def test_test_orders_need_the_trained_models() -> None:
    response = client.get("/api/test-orders")

    assert response.status_code == 503
    assert "trained models" in response.json()["detail"]
