"""The held-out test orders: never used to fit or tune a model, with their real delivery times.

They serve two purposes:

- Checking the models against reality. The demo's orders have no real delivery time;
  these do, so the Test orders page predicts one live and shows how far off each model is.
- Ranking models per order in `/api/predict/compare`. Scoring them on the test orders
  closest to a new one lets the ranking follow the order.
"""

import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from app.services.dataset import COLUMN_DESCRIPTIONS, Cell, to_cell
from ml.manifest import load_dataset_config, resolve_dataset_paths
from ml.train import TIMESTAMP_COLUMN, split_routed_orders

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


# Text columns the order search looks in.
SEARCH_COLUMNS = ("ID", "City", "Weather_conditions", "Road_traffic_density")


@dataclass(frozen=True)
class OrderFeature:
    """One dataset column's value for an order, and whether the models receive it."""

    name: str
    value: Cell
    description: str | None
    model_input: bool


@dataclass(frozen=True)
class HeldOutOrder:
    """One test order: what the models see, when it was placed, and how long it really took."""

    index: int
    order_id: str | None
    placed_at: str | None
    # None where the dataset has no value. The pipelines fill those in.
    inputs: dict[str, str | int | float | None]
    actual_minutes: float


def _load_full_rows(predictions: pd.DataFrame) -> pd.DataFrame | None:
    """The test orders with every dataset column, in the same order as `predictions`.

    Training writes one prediction row per order of the test partition, so repeating the
    split gives the matching rows. Returns None if the dataset isn't the one trained on.
    """
    config = load_dataset_config()
    target = config["schema"]["target_column"]
    path = resolve_dataset_paths().routed_parquet
    if not path.is_file() or not {"order_timestamp", "road_distance_km"} <= set(predictions):
        return None
    try:
        limits = config["serving"]["blocked_road_distance_km"]
        rows = split_routed_orders(pd.read_parquet(path), target, limits).split.test
    except (OSError, ValueError, KeyError) as error:
        logger.warning("Couldn't read the test orders from %s: %s", path, error)
        return None
    same = len(rows) == len(predictions) and (
        np.array_equal(
            rows[TIMESTAMP_COLUMN].dt.strftime("%Y-%m-%dT%H:%M:%S").to_numpy(),
            predictions["order_timestamp"].to_numpy(),
        )
        and np.allclose(rows["road_distance_km"].to_numpy(dtype=float), predictions["road_distance_km"])
        and np.allclose(rows[target].to_numpy(dtype=float), predictions["actual_minutes"])
    )
    if not same:
        logger.info("%s doesn't match the recorded test orders; showing model inputs only.", path.name)
        return None
    return rows.reset_index(drop=True)


@dataclass(frozen=True)
class HeldOutOrders:
    """The test orders' model inputs, real times, and each model's recorded absolute error."""

    inputs: pd.DataFrame
    actual: np.ndarray
    placed_at: np.ndarray | None
    errors: dict[str, np.ndarray]
    # Every dataset column of the same orders, when the dataset is on this server.
    full_rows: pd.DataFrame | None = None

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
        return cls(
            frame[columns].reset_index(drop=True), actual, placed_at, errors, _load_full_rows(frame)
        )

    @property
    def columns(self) -> list[str]:
        return list(self.inputs.columns)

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

    def page(self, page: int, page_size: int, search: str = "") -> tuple[list[HeldOutOrder], int]:
        """One page of the test orders, oldest first, and how many match the search."""
        positions = np.arange(len(self.inputs))
        needle = search.strip()
        if needle:
            table = self.full_rows if self.full_rows is not None else self.inputs
            mask = np.zeros(len(table), dtype=bool)
            for column in SEARCH_COLUMNS:
                if column in table:
                    text = table[column].astype("string").fillna("")
                    mask |= text.str.contains(needle, case=False, regex=False).to_numpy(dtype=bool)
            positions = positions[mask]
        start = (page - 1) * page_size
        return [self._order(int(index)) for index in positions[start : start + page_size]], len(positions)

    def get(self, index: int) -> HeldOutOrder | None:
        """The order at `index`, or None if there is none."""
        return self._order(index) if 0 <= index < len(self.inputs) else None

    def features(self, order: HeldOutOrder) -> list[OrderFeature]:
        """Every known column of the order, model inputs first."""
        values: dict[str, Cell] = dict(order.inputs)
        if self.full_rows is not None:
            row = self.full_rows.iloc[order.index]
            values.update({name: to_cell(row[name]) for name in self.full_rows if name not in values})
        return [
            OrderFeature(name, value, COLUMN_DESCRIPTIONS.get(name), name in order.inputs)
            for name, value in values.items()
        ]

    def _order(self, index: int) -> HeldOutOrder:
        row = self.inputs.iloc[index]
        inputs: dict[str, str | int | float | None] = {}
        for column, value in row.items():
            if pd.isna(value):
                inputs[str(column)] = None
            elif column in INTEGER_COLUMNS:
                inputs[str(column)] = int(value)
            elif isinstance(value, (int, float, np.number)):
                inputs[str(column)] = float(value)
            else:
                inputs[str(column)] = str(value)
        order_id = None
        if self.full_rows is not None and "ID" in self.full_rows:
            value = to_cell(self.full_rows["ID"].iloc[index])
            order_id = None if value is None else str(value)
        placed_at = str(self.placed_at[index]) if self.placed_at is not None else None
        return HeldOutOrder(index, order_id, placed_at, inputs, float(self.actual[index]))
