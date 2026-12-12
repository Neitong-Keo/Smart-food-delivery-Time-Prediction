"""Held-out test orders and live predictions checked against their real delivery times."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.prediction import ModelStatus

Stage = Literal["checkout", "assigned"]


class HeldOutOrderSchema(BaseModel):
    """A test order no model was fitted or tuned on, with its real delivery time."""

    index: int = Field(description="Row in the test set; pass it back to get predictions.")
    placed_at: str | None = Field(description="Local order time from the dataset, without an offset.")
    inputs: dict[str, str | int | float] = Field(description="The model inputs, by training column name.")
    actual_minutes: float


class HeldOutOrderListResponse(BaseModel):
    """A random pick of test orders."""

    stage: Stage
    seed: int
    test_orders: int = Field(description="Orders in the test set.")
    complete_orders: int = Field(description="Test orders with every input recorded; the pick is from these.")
    orders: list[HeldOutOrderSchema]


class CheckedPrediction(BaseModel):
    """One model's live prediction for a test order and how far it was from the real time."""

    model_config = ConfigDict(protected_namespaces=())

    model_id: str
    model_name: str
    selected: bool
    predicted_minutes: float | None = Field(default=None, description="Unrounded, in minutes.")
    error_minutes: float | None = Field(default=None, description="Predicted minus real: positive is late.")
    detail: str | None = None
    test_mae: float | None = Field(default=None, description="Mean absolute error over the whole test set.")


class HeldOutPredictionResponse(BaseModel):
    """Every model's live prediction for one test order."""

    stage: Stage
    model_status: ModelStatus
    order: HeldOutOrderSchema
    predictions: list[CheckedPrediction]
