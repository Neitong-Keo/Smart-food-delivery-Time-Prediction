"""How accurate each model has been on test orders like the one being predicted.

Overall test MAE ranks the models the same way for every order. Scoring them on the
test orders closest to this one lets the ranking follow the order: a model that is
best on average can be worse for, say, festival orders in a traffic jam.
"""

import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

logger = logging.getLogger(__name__)

# How many of the test orders count as "like this one".
SIMILAR_ORDERS = 300
# A difference of this much in a number counts the same as one different category.
NUMERIC_SCALES = {
    "road_distance_km": 3.0,
    "order_hour": 2.0,
    "Delivery_person_Ratings": 0.3,
    "Vehicle_condition": 1.0,
    "multiple_deliveries": 1.0,
}


@dataclass(frozen=True)
class SimilarOrders:
    """The test orders' model inputs and each model's absolute error on them."""

    inputs: pd.DataFrame
    errors: dict[str, np.ndarray]

    @classmethod
    def load(cls, path: Path, columns: list[str], model_ids: list[str]) -> "SimilarOrders | None":
        """Read `test_predictions.csv`, or return None when it lacks the model inputs."""
        if not path.is_file():
            return None
        try:
            frame = pd.read_csv(path)
        except (OSError, ValueError) as error:
            logger.warning("Couldn't read %s: %s", path, error)
            return None
        missing = [column for column in columns if column not in frame]
        if missing or "actual_minutes" not in frame:
            logger.info("%s has no %s; retrain to rank models per order.", path.name, ", ".join(missing))
            return None
        actual = frame["actual_minutes"].to_numpy(dtype=float)
        errors = {
            model_id: np.abs(frame[f"predicted_{model_id}"].to_numpy(dtype=float) - actual)
            for model_id in model_ids
            if f"predicted_{model_id}" in frame
        }
        return cls(frame[columns].reset_index(drop=True), errors) if errors else None

    @property
    def columns(self) -> list[str]:
        return list(self.inputs.columns)

    def mae(self, model_input: dict[str, Any]) -> tuple[dict[str, float], int]:
        """Each model's mean absolute error on the test orders nearest to `model_input`."""
        distance = np.zeros(len(self.inputs))
        for column in self.inputs.columns:
            value = model_input.get(column)
            if value is None:
                continue
            series = self.inputs[column]
            if pd.api.types.is_numeric_dtype(series):
                gap = np.abs(series.to_numpy(dtype=float) - float(value))
                if column == "order_hour":
                    gap = np.minimum(gap, 24 - gap)
                scale = NUMERIC_SCALES.get(column) or float(series.std()) or 1.0
                distance += np.nan_to_num(gap / scale, nan=3.0)
            else:
                distance += series.astype(str).str.lower().to_numpy() != str(value).lower()

        count = min(SIMILAR_ORDERS, len(distance))
        nearest = np.argpartition(distance, count - 1)[:count]
        return {model_id: float(errors[nearest].mean()) for model_id, errors in self.errors.items()}, count
