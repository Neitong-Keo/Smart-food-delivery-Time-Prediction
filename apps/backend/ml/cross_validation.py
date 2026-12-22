"""Check the tuning with time-series cross-validation instead of one validation split.

Training tunes every candidate on a single validation week (see `ml.model_training`). This check
tunes the same grids with k-fold time-series cross-validation on the training and validation
orders together: each fold trains on older orders and validates on the next block of newer ones,
so no fold learns from the future. Each candidate's best setting is then refitted on all of those
orders and scored once on the same test orders as the main run.

The result decides whether cross-validation is worth using. With the current data it picks the
same settings for two of the four models, and its neural network and XGBoost choices score slightly
worse on the test orders, so training keeps the single validation split. The report and the technical
training page describe the outcome.
"""

from typing import Any

import numpy as np
import pandas as pd
from sklearn.model_selection import ParameterGrid, TimeSeriesSplit

from ml.evaluate import evaluate_predictions
from ml.model_training import BASELINE_NAME, CANDIDATES, Candidate, _build
from ml.train import split_routed_orders

N_SPLITS = 5


def cross_validate_tuning(
    records: pd.DataFrame,
    features: list[str],
    target: str,
    distance_limits: dict[str, float],
    *,
    candidates: tuple[Candidate, ...] = CANDIDATES,
    n_splits: int = N_SPLITS,
) -> dict[str, Any]:
    """Tune every candidate with time-series cross-validation and score its pick on the test orders."""
    split = split_routed_orders(records, target, distance_limits).split
    # Training then validation orders, already in time order: the folds keep that order.
    development = pd.concat([split.train, split.validation])
    dev_x, dev_y = development[features], development[target]
    test_x, test_y = split.test[features], split.test[target]
    folds = list(TimeSeriesSplit(n_splits=n_splits).split(development))

    models: dict[str, dict[str, Any]] = {}
    for candidate in candidates:
        trials = []
        for parameters in ParameterGrid(candidate.grid):
            fold_mae = []
            for fit_rows, validation_rows in folds:
                pipeline = _build(candidate, features, parameters)
                pipeline.fit(dev_x.iloc[fit_rows], dev_y.iloc[fit_rows])
                predicted = pipeline.predict(dev_x.iloc[validation_rows])
                fold_mae.append(evaluate_predictions(dev_y.iloc[validation_rows], predicted)["mae"])
            trials.append({
                "parameters": parameters,
                "cv_mae": float(np.mean(fold_mae)),
                "cv_std": float(np.std(fold_mae)),
                "fold_mae": [float(value) for value in fold_mae],
            })
        trials.sort(key=lambda trial: trial["cv_mae"])

        best = trials[0]["parameters"]
        pipeline = _build(candidate, features, best).fit(dev_x, dev_y)
        models[candidate.model_id] = {
            "name": candidate.name,
            "parameters": best,
            "cv_mae": trials[0]["cv_mae"],
            "test": evaluate_predictions(test_y, pipeline.predict(test_x)),
            "trials": trials,
        }

    selected = min(
        (model_id for model_id, model in models.items() if model["name"] != BASELINE_NAME),
        key=lambda model_id: models[model_id]["cv_mae"],
    )
    return {
        "n_splits": n_splits,
        "development_orders": len(development),
        "test_orders": len(split.test),
        "folds": [
            {"fit_orders": len(fit_rows), "validation_orders": len(validation_rows)}
            for fit_rows, validation_rows in folds
        ],
        "selected_model_id": selected,
        "models": models,
    }


def compare_with_training(cv: dict[str, Any], manifest: dict[str, Any]) -> list[dict[str, Any]]:
    """One row per model: the setting and test score of each method, and whether they agree."""
    rows = []
    for model_id, model in cv["models"].items():
        trained = manifest["models"][model_id]
        rows.append({
            "model_id": model_id,
            "name": model["name"],
            "single_split_parameters": trained["parameters"],
            "single_split_test_mae": trained["test"]["mae"],
            "cv_parameters": model["parameters"],
            "cv_test_mae": model["test"]["mae"],
            "same_parameters": model["parameters"] == trained["parameters"],
        })
    return rows
