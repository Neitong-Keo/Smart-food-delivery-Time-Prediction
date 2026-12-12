"""Delivery prediction API contract."""

from typing import Literal

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, model_validator

# Lowercase labels produced by the dataset cleaning step for `Type_of_order`.
OrderType = Literal["snack", "meal", "drinks", "buffet"]
ModelStatus = Literal["demo", "live"]
ModelAvailability = Literal["demo", "live", "unavailable"]
IssueSeverity = Literal["warning", "blocked"]
# Lowercase labels produced by dataset cleaning for `Weather_conditions` and `Road_traffic_density`.
Weather = Literal["sunny", "cloudy", "windy", "fog", "stormy", "sandstorms"]
Traffic = Literal["low", "medium", "high", "jam"]


class AssignedRider(BaseModel):
    """What becomes known once a rider accepts the order.

    The rider's age and ID are deliberately not accepted: see `assigned_model_features`
    in ml/configs/dataset.yaml.
    """

    rating: float = Field(ge=1, le=5, description="The rider's average rating, 1 to 5.")
    vehicle_condition: int = Field(ge=0, le=3, description="Vehicle condition score, 0 to 3.")
    extra_deliveries: int = Field(
        ge=0, le=3, description="Other orders the rider carries on the same trip."
    )
    weather: Weather
    traffic: Traffic


class PredictionRequest(BaseModel):
    """Order-time information sent by the frontend.

    `road_distance_km` is the actual distance along the road from the routing
    service. A prediction cannot be made without it.
    """

    restaurant_id: str = Field(min_length=1, max_length=64)
    restaurant_latitude: float = Field(ge=-90, le=90)
    restaurant_longitude: float = Field(ge=-180, le=180)
    delivery_latitude: float = Field(ge=-90, le=90)
    delivery_longitude: float = Field(ge=-180, le=180)
    road_distance_km: float = Field(ge=0, le=500)
    route_duration_minutes: float | None = Field(default=None, ge=0, le=1440)
    order_type: OrderType = "meal"
    is_festival: bool = False
    order_placed_at: AwareDatetime | None = Field(
        default=None,
        description="Order time with its UTC offset. The restaurant's local clock supplies order_hour.",
    )
    model_id: str | None = Field(
        default=None,
        pattern=r"^[a-z0-9_]{1,32}$",
        description="Model to predict with, from GET /api/models. Defaults to the selected model.",
    )
    rider: AssignedRider | None = Field(
        default=None,
        description="Rider and conditions at assignment. Required by POST /api/predict/assigned.",
    )

    @model_validator(mode="after")
    def reject_null_island(self) -> "PredictionRequest":
        """Treat (0, 0) as a missing location, matching dataset cleaning."""
        if self.delivery_latitude == 0 and self.delivery_longitude == 0:
            raise ValueError("Delivery location is missing.")
        return self


class PredictionIssue(BaseModel):
    """A reason a prediction is blocked or may be less accurate."""

    code: str
    severity: IssueSeverity
    message: str


class PredictionResponse(BaseModel):
    """Predicted total delivery time and where the value came from."""

    model_config = ConfigDict(protected_namespaces=())

    predicted_delivery_time_minutes: int = Field(ge=1)
    model_status: ModelStatus
    model_id: str
    model_name: str
    warnings: list[PredictionIssue] = Field(default_factory=list)


class ModelScores(BaseModel):
    """Errors in minutes on one evaluation partition."""

    mae: float
    rmse: float
    r2: float
    mean_signed_error_minutes: float | None = None


class ModelSummary(BaseModel):
    """One model the API serves and how it scored when it was trained."""

    model_config = ConfigDict(protected_namespaces=())

    id: str
    name: str
    selected: bool
    status: ModelAvailability
    detail: str | None = None
    validation: ModelScores | None = None
    test: ModelScores | None = None


class ModelListResponse(BaseModel):
    """Models available for prediction, in display order."""

    selected_model_id: str
    models: list[ModelSummary]


class ModelPrediction(BaseModel):
    """One model's prediction for an order, or why it has none."""

    model_config = ConfigDict(protected_namespaces=())

    model_id: str
    model_name: str
    selected: bool
    predicted_delivery_time_minutes: int | None = Field(default=None, ge=1)
    detail: str | None = None
    test_mae: float | None = None
    similar_mae: float | None = Field(
        default=None,
        description="Mean absolute error on the test orders most like this one, in minutes.",
    )


class PredictionComparisonResponse(BaseModel):
    """Every served model's prediction for the same order."""

    model_config = ConfigDict(protected_namespaces=())

    model_status: ModelStatus
    selected_model_id: str
    predictions: list[ModelPrediction]
    warnings: list[PredictionIssue] = Field(default_factory=list)
    similar_orders: int | None = Field(
        default=None, description="How many test orders `similar_mae` is measured on."
    )


class PredictionPreviewResponse(BaseModel):
    """The exact model inputs for an order, checked before predicting."""

    model_config = ConfigDict(protected_namespaces=())

    can_predict: bool
    model_input: dict[str, str | int | float | None]
    issues: list[PredictionIssue]


class ServingLimitsResponse(BaseModel):
    """Input ranges applied to live predictions."""

    training_road_distance_min_km: float
    training_road_distance_max_km: float
    blocked_road_distance_min_km: float
    blocked_road_distance_max_km: float
    supported_order_hours: list[int]


class ModelInfoResponse(BaseModel):
    """Which predictor is serving and what it expects."""

    model_config = ConfigDict(protected_namespaces=())

    model_status: ModelAvailability
    detail: str | None = None
    feature_columns: list[str]
    limits: ServingLimitsResponse
    metrics: dict[str, str | float] | None = None
