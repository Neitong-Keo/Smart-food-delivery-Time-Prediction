from pathlib import Path

import pandas as pd

from app.services.prediction.similar import SimilarOrders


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
    monkeypatch.setattr("app.services.prediction.similar.SIMILAR_ORDERS", 10)
    similar = SimilarOrders.load(_write(tmp_path / "test_predictions.csv"), ["City", "road_distance_km"], ["a", "b"])
    assert similar is not None

    metro, count = similar.mae({"City": "Metropolitan", "road_distance_km": 10.0})
    urban, _ = similar.mae({"City": "Urban", "road_distance_km": 10.0})

    assert count == 10
    assert metro["a"] < metro["b"]
    assert urban["b"] < urban["a"]


def test_nearest_orders_are_used_first(tmp_path, monkeypatch):
    # The 3 nearest are Urban orders 9 to 11 km; a Metropolitan order at 10 km counts as 3 km away.
    monkeypatch.setattr("app.services.prediction.similar.SIMILAR_ORDERS", 3)
    similar = SimilarOrders.load(_write(tmp_path / "test_predictions.csv"), ["City", "road_distance_km"], ["a", "b"])

    errors, count = similar.mae({"City": "Urban", "road_distance_km": 10.0})

    assert count == 3
    assert errors == {"a": 10.0, "b": 1.0}


def test_missing_inputs_disable_it(tmp_path):
    path = _write(tmp_path / "test_predictions.csv")
    assert SimilarOrders.load(path, ["City", "Weather_conditions"], ["a"]) is None
    assert SimilarOrders.load(tmp_path / "missing.csv", ["City"], ["a"]) is None
