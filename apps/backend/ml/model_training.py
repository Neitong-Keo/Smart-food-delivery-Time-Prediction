"""Train, compare, and export road-distance ETA regression models."""

import hashlib
import json
import os
from collections.abc import Callable
from dataclasses import dataclass, replace
from functools import partial
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import TransformedTargetRegressor
from sklearn.dummy import DummyRegressor
from sklearn.inspection import permutation_importance
from sklearn.linear_model import LinearRegression
from sklearn.model_selection import ParameterGrid
from sklearn.neural_network import MLPRegressor
from sklearn.pipeline import Pipeline, make_pipeline
from sklearn.preprocessing import StandardScaler
from xgboost import XGBRegressor

from ml import DEFAULT_DATASET_CONFIG_PATH
from ml.evaluate import evaluate_eta_range, evaluate_predictions
from ml.manifest import load_dataset_config, resolve_dataset_paths
from ml.pipeline import build_training_pipeline
from ml.train import TIMESTAMP_COLUMN, split_routed_orders

SEED = 42
BASELINE_NAME = "Median baseline"


@dataclass(frozen=True)
class Candidate:
    model_id: str
    name: str
    estimator: Callable[..., Any]
    grid: dict[str, list[Any]]


def _neural_network(**parameters: Any) -> TransformedTargetRegressor:
    """A small network that learns on scaled inputs and minutes, and predicts in minutes.

    Gradient descent needs inputs of a similar size, so both sides are standardised here and the
    other models keep the shared preprocessing. Training stops by itself once the error on a
    random tenth of the fitting orders stops improving.
    """
    network = MLPRegressor(
        activation="relu", early_stopping=True, max_iter=300, random_state=SEED, **parameters
    )
    return TransformedTargetRegressor(
        regressor=make_pipeline(StandardScaler(), network), transformer=StandardScaler()
    )


# A reference point and three models from different families: a weighted sum, a neural network and
# boosted trees. Comparing them shows whether learning curves and combinations is worth it on this
# data. The other models from the course were considered and not trained: logistic regression
# classifies and our target is a number, an SVM is slow on tens of thousands of rows, and K-Means
# is unsupervised. The technical training page and the report give the full reasons.
#
# Each grid spans a small and a large value of the settings that matter most, so the validation
# scores show which direction helps. The trials of every grid are saved in the manifest's "tuning".

# Reference point: always the training median, so the scores show whether the inputs help at all.
MEDIAN_BASELINE = Candidate("median", BASELINE_NAME, DummyRegressor, {"strategy": ["median"]})
# Simplest model that uses the inputs. Forcing positive weights is tried because more distance or
# traffic should never shorten a delivery, but inputs such as a higher rating do, so it scores worse.
LINEAR_REGRESSION = Candidate(
    "linear_regression", "Linear Regression", LinearRegression, {"positive": [False, True]}
)
CANDIDATES = (
    MEDIAN_BASELINE,
    LINEAR_REGRESSION,
    # Two hidden layers of ReLU neurons, which learn curves and combinations of inputs. 25 and 15
    # neurons is the size used in the course lab; the other size is about twice as wide. The
    # learning rate is the size of each gradient descent step.
    Candidate(
        "neural_network",
        "Neural Network",
        _neural_network,
        {"hidden_layer_sizes": [[25, 15], [50, 25]], "learning_rate_init": [0.001, 0.01]},
    ),
    # Trees that correct each other. The learning rate and the number of trees work together: small
    # steps (0.03) need more trees before the model has finished learning.
    Candidate(
        "xgboost",
        "XGBoost",
        partial(XGBRegressor, n_jobs=2, random_state=SEED),
        {"max_depth": [3, 5], "learning_rate": [0.03, 0.1], "n_estimators": [150, 300]},
    ),
)


@dataclass(frozen=True)
class TrainingResult:
    """Every refitted candidate, the training report, and per-order test predictions."""

    selected: Pipeline
    pipelines: dict[str, Pipeline]
    report: dict[str, Any]
    test_predictions: pd.DataFrame


def _build(candidate: Candidate, features: list[str], parameters: dict[str, Any]) -> Pipeline:
    return build_training_pipeline(features, candidate.estimator(**parameters))


def fit_models(
    records: pd.DataFrame,
    features: list[str],
    target: str,
    distance_limits: dict[str, float],
    *,
    candidates: tuple[Candidate, ...] = CANDIDATES,
) -> TrainingResult:
    """Tune each candidate on validation, refit all of them, and score them on newer orders.

    The model with the lowest validation MAE (excluding the median baseline) is selected.
    Every candidate is then refitted on training + validation orders with its best
    settings and evaluated once on the test orders, so the app can compare them.
    """
    required = {target, "road_distance_km", *features}
    missing = sorted(required - set(records.columns))
    if missing:
        raise ValueError(f"Route-enriched dataset is missing columns: {', '.join(missing)}.")
    if target in features or "road_distance_km" not in features:
        raise ValueError("Use road_distance_km as a feature and keep delivery time as the target.")

    routed_split = split_routed_orders(records, target, distance_limits)
    split = routed_split.split
    if len(split.validation) < 2 or len(split.test) < 2:
        raise ValueError("At least two orders are needed in each evaluation partition.")

    train_x, train_y = split.train[features], split.train[target]
    val_x, val_y = split.validation[features], split.validation[target]
    comparison: dict[str, dict[str, float]] = {}
    all_trials: dict[str, list[dict[str, Any]]] = {}
    tuned_on_training: dict[str, Pipeline] = {}
    for candidate in candidates:
        trials = []
        best_mae = np.inf
        for parameters in ParameterGrid(candidate.grid):
            pipeline = _build(candidate, features, parameters).fit(train_x, train_y)
            scores = evaluate_predictions(val_y, pipeline.predict(val_x))
            trials.append({"parameters": parameters, **scores})
            if scores["mae"] < best_mae:
                best_mae = scores["mae"]
                tuned_on_training[candidate.name] = pipeline
        trials.sort(key=lambda trial: trial["mae"])
        comparison[candidate.name] = {key: trials[0][key] for key in ("mae", "rmse", "r2")}
        all_trials[candidate.name] = trials

    tuning = {name: trials for name, trials in all_trials.items() if name != BASELINE_NAME}
    selected = min(
        (candidate for candidate in candidates if candidate.name != BASELINE_NAME),
        key=lambda candidate: comparison[candidate.name]["mae"],
    )
    importance = {
        name: _feature_importance(tuned_on_training[name], val_x, val_y, features) for name in tuning
    }

    final_training = pd.concat([split.train, split.validation])
    test_x = split.test[features]
    actual = split.test[target].to_numpy(dtype=float)
    pipelines: dict[str, Pipeline] = {}
    models: dict[str, dict[str, Any]] = {}
    predictions = pd.DataFrame({
        "order_timestamp": split.test[TIMESTAMP_COLUMN].dt.strftime("%Y-%m-%dT%H:%M:%S").to_numpy(),
        "road_distance_km": split.test["road_distance_km"].to_numpy(dtype=float, na_value=np.nan),
        "order_hour": split.test["order_hour"].to_numpy(dtype=float, na_value=np.nan)
        if "order_hour" in split.test
        else np.nan,
        "actual_minutes": actual,
    })
    # Keep every model input, so the API can score each model on test orders like a new one.
    for column in features:
        if column not in predictions:
            predictions[column] = split.test[column].to_numpy()
    for candidate in candidates:
        model_id = candidate.model_id
        parameters = all_trials[candidate.name][0]["parameters"]
        pipeline = _build(candidate, features, parameters)
        pipeline.fit(final_training[features], final_training[target])
        predicted = pipeline.predict(test_x)
        errors = predicted - actual
        pipelines[model_id] = pipeline
        predictions[f"predicted_{model_id}"] = predicted
        models[model_id] = {
            "name": candidate.name,
            "selected": candidate == selected,
            "parameters": parameters,
            "artifact": f"models/{model_id}.joblib",
            "validation": comparison[candidate.name],
            "test": {
                **evaluate_predictions(actual, predicted),
                "mean_signed_error_minutes": float(errors.mean()),
            },
            **(
                {"validation_feature_importance_mae_increase": importance[candidate.name]}
                if candidate.name in importance
                else {}
            ),
        }

    selected_id, selected_name = selected.model_id, selected.name
    selected_predicted = predictions[f"predicted_{selected_id}"].to_numpy()
    predictions["predicted_minutes"] = selected_predicted
    predictions["error_minutes"] = selected_predicted - actual
    report = {
        "model_name": selected_name,
        "selected_model_id": selected_id,
        "features": features,
        "target": target,
        "rows_in_source": len(records),
        "rows_missing_road_distance": routed_split.missing_road_distance,
        "rows_outside_road_distance_limits": routed_split.outside_road_distance_limits,
        "rows_without_usable_timestamp": split.missing_timestamps + split.invalid_timestamps,
        "split": json.loads(split.summary().to_json(orient="index", date_format="iso")),
        "training_road_distance_km": {
            "min": float(final_training["road_distance_km"].min()),
            "max": float(final_training["road_distance_km"].max()),
        },
        "validation": comparison,
        "tuning": tuning,
        "selected_parameters": models[selected_id]["parameters"],
        "selected_model_beats_median_on_validation": (
            comparison[selected_name]["mae"] < comparison[BASELINE_NAME]["mae"]
        ),
        "validation_feature_importance_mae_increase": importance[selected_name],
        "test": models[selected_id]["test"],
        "models": models,
    }
    # The dataset encodes the city in the rider ID. Use it to audit the model,
    # while keeping the identifier out of training and the prediction export.
    bengaluru = np.zeros(len(actual), dtype=bool)
    if "Delivery_person_ID" in split.test:
        bengaluru = split.test["Delivery_person_ID"].str.startswith("BANGRES", na=False).to_numpy(dtype=bool)
    if bengaluru.any():
        report["bengaluru"] = {
            "orders": int(bengaluru.sum()),
            "models": {
                model_id: float(np.abs(predictions[f"predicted_{model_id}"].to_numpy()[bengaluru] - actual[bengaluru]).mean())
                for model_id in models
            },
        }

    calibration_errors = val_y.to_numpy(dtype=float) - tuned_on_training[selected_name].predict(val_x)
    report["eta_range"] = evaluate_eta_range(calibration_errors, actual, selected_predicted, bengaluru)
    return TrainingResult(pipelines[selected_id], pipelines, report, predictions)


def _feature_importance(
    pipeline: Pipeline, val_x: pd.DataFrame, val_y: pd.Series, features: list[str]
) -> dict[str, float]:
    """Average increase in validation MAE when one feature's values are shuffled."""
    result = permutation_importance(
        pipeline, val_x, val_y, scoring="neg_mean_absolute_error", n_repeats=5, random_state=SEED
    )
    return {feature: float(value) for feature, value in zip(features, result.importances_mean)}


def _save_evaluation_chart(predictions: pd.DataFrame, path: Path) -> None:
    import matplotlib

    matplotlib.use("Agg")
    from matplotlib import pyplot as plt

    fig, (actual_plot, error_plot) = plt.subplots(1, 2, figsize=(10, 4), layout="constrained")
    actual = predictions["actual_minutes"]
    predicted = predictions["predicted_minutes"]
    limits = [min(actual.min(), predicted.min()), max(actual.max(), predicted.max())]
    actual_plot.scatter(actual, predicted, s=8, alpha=0.2, color="#136b76")
    actual_plot.plot(limits, limits, "--", color="#475569", linewidth=1)
    actual_plot.set(xlabel="Actual minutes", ylabel="Predicted minutes", title="Actual vs. predicted")
    error_plot.hist(predictions["error_minutes"], bins=30, color="#136b76")
    error_plot.axvline(0, color="#475569", linestyle="--", linewidth=1)
    error_plot.set(xlabel="Predicted minus actual minutes", ylabel="Orders", title="Prediction errors")
    fig.savefig(path, dpi=160)
    plt.close(fig)


def run_model_training(
    config_path: Path = DEFAULT_DATASET_CONFIG_PATH,
    *,
    candidates: tuple[Candidate, ...] = CANDIDATES,
    output_dir: Path | None = None,
) -> dict:
    """Export every refitted candidate, the selected pipeline, and the training evidence.

    The models use `serving.model_features`, which include the assigned rider's details.
    Files go to the artifacts directory unless `output_dir` says otherwise.
    """
    config = load_dataset_config(config_path)
    paths = resolve_dataset_paths(config_path)
    if output_dir is not None:
        paths = replace(
            paths,
            artifacts_dir=output_dir,
            model_artifact=output_dir / "model.joblib",
            metrics_artifact=output_dir / "metrics.json",
            model_manifest=output_dir / "manifest.json",
            models_dir=output_dir / "models",
        )
    data_path = paths.routed_parquet
    if not data_path.is_file():
        raise FileNotFoundError(f"Missing '{data_path}'. Run 'python -m ml.scripts.enrich_routes' first.")

    serving = config["serving"]
    result = fit_models(
        pd.read_parquet(data_path),
        serving["model_features"],
        config["schema"]["target_column"],
        serving["blocked_road_distance_km"],
        candidates=candidates,
    )
    report = dict(result.report)
    with data_path.open("rb") as source:
        report["dataset_sha256"] = hashlib.file_digest(source, "sha256").hexdigest()

    name = report["model_name"]
    metrics = {
        "model_name": name,
        **{f"validation_{key}": value for key, value in report["validation"][name].items()},
        **{f"test_{key}": report["test"][key] for key in ("mae", "rmse", "r2")},
    }
    paths.models_dir.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=paths.artifacts_dir) as temp:
        staged = Path(temp)
        outputs = {
            staged / "metrics.json": paths.metrics_artifact,
            staged / "manifest.json": paths.model_manifest,
            staged / "evaluation.png": paths.artifacts_dir / "evaluation.png",
            staged / "test_predictions.csv": paths.artifacts_dir / "test_predictions.csv",
            staged / "model.joblib": paths.model_artifact,
        }
        (staged / "metrics.json").write_text(json.dumps(metrics, indent=2, allow_nan=False), encoding="utf-8")
        (staged / "manifest.json").write_text(json.dumps(report, indent=2, allow_nan=False), encoding="utf-8")
        result.test_predictions.to_csv(staged / "test_predictions.csv", index=False)
        _save_evaluation_chart(result.test_predictions, staged / "evaluation.png")
        joblib.dump(result.selected, staged / "model.joblib", compress=3)
        for model_id, pipeline in result.pipelines.items():
            file = staged / f"{model_id}.joblib"
            joblib.dump(pipeline, file, compress=3)
            outputs[file] = paths.models_dir / file.name
        for source, destination in outputs.items():
            os.replace(source, destination)
    return report
