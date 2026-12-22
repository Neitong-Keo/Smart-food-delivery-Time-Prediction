"""Held-out test orders and live predictions checked against their real delivery times."""

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.prediction import ModelStatus


class HeldOutOrderSchema(BaseModel):
    """A test order no model was fitted or tuned on, with its real delivery time."""

    index: int = Field(description="Row in the test set; pass it back to get predictions.")
    order_id: str | None = Field(description="Order ID from the dataset.")
    placed_at: str | None = Field(description="Local order time from the dataset, without an offset.")
    inputs: dict[str, str | int | float | None] = Field(
        description="The model inputs, by training column name. Null where the dataset has no value."
    )
    actual_minutes: float


class HeldOutOrderListResponse(BaseModel):
    """One page of the test orders, oldest first."""

    test_orders: int = Field(description="Orders in the test set.")
    matched_orders: int = Field(description="Orders that match the search.")
    page: int
    page_size: int
    page_count: int
    orders: list[HeldOutOrderSchema]


class OrderFeatureSchema(BaseModel):
    """One dataset column's value for a test order."""

    model_config = ConfigDict(protected_namespaces=())

    name: str
    value: str | int | float | bool | None
    description: str | None
    model_input: bool = Field(description="Whether every model receives this column.")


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
    """Every model's live prediction for one test order, with all of the order's columns."""

    model_config = ConfigDict(protected_namespaces=())

    model_status: ModelStatus
    order: HeldOutOrderSchema
    features: list[OrderFeatureSchema] = Field(description="Every dataset column, model inputs first.")
    predictions: list[CheckedPrediction]
