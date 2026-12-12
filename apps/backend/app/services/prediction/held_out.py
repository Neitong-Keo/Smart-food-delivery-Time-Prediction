"""The held-out test orders: never used to fit or tune a model, with their real delivery times.

They serve two purposes:

- Ranking models per order. Overall test MAE ranks the models the same way for every
  order. Scoring them on the test orders closest to this one lets the ranking follow the
  order: a model that is best on average can be worse for, say, festival orders in a jam.
- Checking the models against reality. The demo's orders have no real delivery time;
  these do, so the app can predict one live and show how far off each model is.
"""

import logging
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from app.schemas.prediction import AssignedRider
from app.services.prediction.features import ASSIGNED_MODEL_COLUMNS, DeliveryFeatures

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
INTEGER_COLUMNS = frozenset({"order_hour", "Vehicle_condition", "multiple_deliveries"})


@dataclass(frozen=True)
class HeldOutOrder:
    """One test order: what the model sees, when it was placed, and how long it really took."""

    index: int
    placed_at: str | None
    inputs: dict[str, str | int | float]
    actual_minutes: float

    def features(self) -> DeliveryFeatures:
        """The order as the API's predictors receive it."""
        values = self.inputs
        try:
            placed_at = datetime.fromisoformat(self.placed_at) if self.placed_at else None
        except ValueError:
            placed_at = None
        rider = None
        if ASSIGNED_MODEL_COLUMNS <= values.keys():
            rider = AssignedRider(
                rating=float(values["Delivery_person_Ratings"]),
                vehicle_condition=int(values["Vehicle_condition"]),
                extra_deliveries=int(values["multiple_deliveries"]),
                weather=str(values["Weather_conditions"]),  # type: ignore[arg-type]
                traffic=str(values["Road_traffic_density"]),  # type: ignore[arg-type]
            )
        return DeliveryFeatures(
            order_type="meal",  # not a model input
            is_festival=values.get("Festival") == "yes",
            city_type=str(values.get("City", "Metropolitan")),  # type: ignore[arg-type]
            order_hour=int(values.get("order_hour", placed_at.hour if placed_at else 12)),
            order_day_of_week=placed_at.weekday() if placed_at else 0,
            road_distance_km=float(values["road_distance_km"]),
            route_duration_minutes=None,
            rider=rider,
        )


@dataclass(frozen=True)
class HeldOutOrders:
    """The test orders' model inputs, real times, and each model's recorded absolute error."""

    inputs: pd.DataFrame
    actual: np.ndarray
    placed_at: np.ndarray | None
    errors: dict[str, np.ndarray]

    @classmethod
    def load(cls, path: Path, columns: list[str], model_ids: list[str]) -> "HeldOutOrders | None":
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
            logger.info("%s has no %s; retrain to use the test orders.", path.name, ", ".join(missing))
            return None
        actual = frame["actual_minutes"].to_numpy(dtype=float)
        errors = {
            model_id: np.abs(frame[f"predicted_{model_id}"].to_numpy(dtype=float) - actual)
            for model_id in model_ids
            if f"predicted_{model_id}" in frame
        }
        if not errors:
            return None
        placed_at = frame["order_timestamp"].astype(str).to_numpy() if "order_timestamp" in frame else None
        return cls(frame[columns].reset_index(drop=True), actual, placed_at, errors)

    @property
    def columns(self) -> list[str]:
        return list(self.inputs.columns)

    @property
    def complete(self) -> np.ndarray:
        """Positions of the orders with every model input recorded."""
        return np.flatnonzero(self.inputs.notna().all(axis=1).to_numpy())

    def similar_mae(self, model_input: dict[str, Any]) -> tuple[dict[str, float], int]:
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

    def sample(self, count: int, seed: int) -> list[HeldOutOrder]:
        """A repeatable random pick of complete orders, oldest first."""
        complete = self.complete
        rng = np.random.default_rng(seed)
        picked = rng.choice(complete, size=min(count, len(complete)), replace=False)
        return [self._order(int(index)) for index in sorted(picked)]

    def get(self, index: int) -> HeldOutOrder | None:
        """The order at `index`, or None if there is none or an input is missing."""
        if not 0 <= index < len(self.inputs) or self.inputs.iloc[index].isna().any():
            return None
        return self._order(index)

    def _order(self, index: int) -> HeldOutOrder:
        row = self.inputs.iloc[index]
        inputs: dict[str, str | int | float] = {}
        for column, value in row.items():
            if column in INTEGER_COLUMNS:
                inputs[str(column)] = int(value)
            elif isinstance(value, (int, float, np.number)):
                inputs[str(column)] = float(value)
            else:
                inputs[str(column)] = str(value)
        placed_at = str(self.placed_at[index]) if self.placed_at is not None else None
        return HeldOutOrder(index, placed_at, inputs, float(self.actual[index]))
