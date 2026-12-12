"""Check the report export against the prepared dataset and training artifacts."""

import json
from pathlib import Path
from runpy import run_path

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app
from ml.manifest import resolve_dataset_paths
from ml.report import export_report


def test_report_export_matches_the_training_manifest(tmp_path) -> None:
    paths = resolve_dataset_paths()
    if not (paths.routed_parquet.is_file() and paths.model_manifest.is_file()):
        pytest.skip("Route-enriched dataset or training artifacts not present.")
    manifest = json.loads(paths.model_manifest.read_text(encoding="utf-8"))
    if "models" not in manifest:
        pytest.skip("Artifacts predate per-model results. Retrain to export the report.")

    written = {path.name: json.loads(path.read_text(encoding="utf-8")) for path in export_report(tmp_path)}

    assert set(written) == {"eda.json", "outliers.json", "model.json"}
    model = written["model.json"]
    assert model["selected_model_id"] == manifest["selected_model_id"]
    assert [row["id"] for row in model["models"]] == list(manifest["models"])
    assert sum(day["training"] + day["validation"] + day["test"] for day in model["split"]["daily"]) == sum(
        partition["Rows"] for partition in manifest["split"].values()
    )
    histogram = model["evaluation"]["error_histogram"]
    assert all(sum(row[model_id] for row in histogram) <= model["evaluation"]["test_orders"] for model_id in manifest["models"])
    evaluation = model["evaluation"]
    bengaluru = evaluation["bengaluru"]
    assert 0 < bengaluru["orders"] < evaluation["test_orders"]
    assert set(bengaluru["models"]) == set(manifest["models"])
    ranges = evaluation["eta_range"]
    assert ranges["calibration_orders"] == manifest["split"]["Validation"]["Rows"]
    assert ranges["coverage"]["all"]["orders"] == evaluation["test_orders"]
    assert ranges["coverage"]["bengaluru"]["orders"] == bengaluru["orders"]
    for result in ranges["coverage"].values():
        assert result["covered"] + result["early"] + result["late"] == result["orders"]
    funnel = written["outliers.json"]["funnel"]
    assert [step["rows"] for step in funnel] == sorted((step["rows"] for step in funnel), reverse=True)
    eda = written["eda.json"]
    assert sum(row["orders"] for row in eda["target_histogram"]) == eda["rows"]
    assigned_manifest = json.loads((paths.assigned_artifacts_dir / "manifest.json").read_text(encoding="utf-8"))
    assigned = model["assigned"]
    assert [row["id"] for row in assigned["models"]] == list(assigned_manifest["models"])
    assert {row["column"] for row in assigned["features"]} == set(assigned_manifest["features"])
    assert {row["column"] for row in assigned["features"] if row["checkout"]} == set(manifest["features"])
    checks = assigned["feature_checks"]
    assert {row["column"] for row in checks["additions"]} >= {"Delivery_person_Age", "Type_of_vehicle"}
    selected = next(row for row in assigned["models"] if row["selected"])
    # The check refits on training orders only, as tuning did, so it matches the validation score.
    assert checks["base_validation_mae"] == pytest.approx(selected["validation"]["mae"], abs=0.001)

    repo = Path(__file__).resolve().parents[4]
    committed_report = json.loads((repo / "apps/web/public/report/model.json").read_text(encoding="utf-8"))
    check_release = run_path(str(repo / "infra/check-model-release.py"))["check_model_release"]
    client = TestClient(create_app(Settings(prediction_mode="model")))
    info = client.get("/api/model").json()
    catalog = client.get("/api/models").json()
    assigned_catalog = client.get("/api/models/assigned").json()
    check_release(committed_report, info, catalog, assigned_catalog)
    with pytest.raises(ValueError, match="catalog does not match"):
        check_release(committed_report, info, {**catalog, "models": catalog["models"][:1]}, assigned_catalog)
    with pytest.raises(ValueError, match="rider-assigned model catalog does not match"):
        check_release(committed_report, info, catalog, {**assigned_catalog, "models": assigned_catalog["models"][:1]})
