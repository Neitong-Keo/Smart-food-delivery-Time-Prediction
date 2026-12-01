"""Regression metrics for delivery times measured in minutes."""

from typing import Any

import numpy as np
from sklearn.metrics import mean_absolute_error, r2_score, root_mean_squared_error


def evaluate_predictions(y_true: Any, y_pred: Any) -> dict[str, float]:
    """Return MAE, RMSE, and R² for the same set of orders."""
    return {
        "mae": float(mean_absolute_error(y_true, y_pred)),
        "rmse": float(root_mean_squared_error(y_true, y_pred)),
        "r2": float(r2_score(y_true, y_pred)),
    }


def evaluate_eta_range(
    calibration_errors: np.ndarray, actual: np.ndarray, predicted: np.ndarray, bengaluru: np.ndarray
) -> dict:
    """Measure coverage for whole-minute ETAs using signed validation residuals."""
    low_offset, high_offset = np.quantile(calibration_errors, [0.1, 0.9])
    low = np.maximum(1, np.floor(predicted + low_offset))
    high = np.maximum(1, np.ceil(predicted + high_offset))
    slices = {
        "all": np.ones(len(actual), dtype=bool),
        "bengaluru": bengaluru,
        "long_deliveries": actual >= 40,
    }
    coverage = {}
    for name, mask in slices.items():
        if not mask.any():
            continue
        early = actual[mask] < low[mask]
        late = actual[mask] > high[mask]
        coverage[name] = {
            "orders": int(mask.sum()),
            "covered": int((~(early | late)).sum()),
            "early": int(early.sum()),
            "late": int(late.sum()),
            "mean_width_minutes": float((high[mask] - low[mask]).mean()),
        }
    return {
        "nominal_coverage": 0.8,
        "calibration_orders": len(calibration_errors),
        "lower_offset_minutes": float(low_offset),
        "upper_offset_minutes": float(high_offset),
        "coverage": coverage,
    }

