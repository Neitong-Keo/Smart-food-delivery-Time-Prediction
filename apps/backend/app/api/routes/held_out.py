"""Predict test orders the models never saw and compare with their real delivery times."""

from math import ceil, isfinite
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Request, status

from app.schemas.held_out import (
    CheckedPrediction,
    HeldOutOrderListResponse,
    HeldOutOrderSchema,
    HeldOutPredictionResponse,
    OrderFeatureSchema,
)
from app.services.prediction import ModelRegistry, PredictionUnavailableError
from app.services.prediction.held_out import HeldOutOrder, HeldOutOrders

router = APIRouter(prefix="/api/test-orders", tags=["test orders"])


def _registry(request: Request) -> ModelRegistry:
    return request.app.state.models


def _held_out(registry: ModelRegistry) -> HeldOutOrders:
    if registry.held_out is None:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The test orders aren't available. Run the API with the trained models.",
        )
    return registry.held_out


def _schema(order: HeldOutOrder) -> HeldOutOrderSchema:
    return HeldOutOrderSchema(
        index=order.index,
        order_id=order.order_id,
        placed_at=order.placed_at,
        inputs=order.inputs,
        actual_minutes=order.actual_minutes,
    )


@router.get("", response_model=HeldOutOrderListResponse)
def list_test_orders(
    request: Request,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=200)] = 100,
    search: Annotated[str, Query(max_length=100)] = "",
) -> HeldOutOrderListResponse:
    """One page of every test order, oldest first. Search by order ID, city, weather or traffic."""
    held_out = _held_out(_registry(request))
    orders, matched = held_out.page(page, page_size, search)
    return HeldOutOrderListResponse(
        test_orders=len(held_out.inputs),
        matched_orders=matched,
        page=page,
        page_size=page_size,
        page_count=max(1, ceil(matched / page_size)),
        orders=[_schema(order) for order in orders],
    )


@router.get("/{index}/predictions", response_model=HeldOutPredictionResponse)
def predict_test_order(request: Request, index: int) -> HeldOutPredictionResponse:
    """Run every model on one test order now, and give each one's error against the real time."""
    registry = _registry(request)
    held_out = _held_out(registry)
    order = held_out.get(index)
    if order is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="No test order with that index.")

    predictions = []
    for model in registry.models:
        minutes: float | None = None
        detail: str | None = None
        try:
            minutes = float(model.predictor.predict_inputs(order.inputs))
            if not isfinite(minutes):
                raise PredictionUnavailableError("The model returned an invalid result.")
        except PredictionUnavailableError as error:
            minutes, detail = None, str(error)
        predictions.append(
            CheckedPrediction(
                model_id=model.id,
                model_name=model.name,
                selected=model.selected,
                predicted_minutes=minutes,
                error_minutes=None if minutes is None else minutes - order.actual_minutes,
                detail=detail,
                test_mae=(model.test or {}).get("mae"),
            )
        )

    return HeldOutPredictionResponse(
        model_status="live" if registry.selected.predictor.status == "live" else "demo",
        order=_schema(order),
        features=[
            OrderFeatureSchema(
                name=feature.name,
                value=feature.value,
                description=feature.description,
                model_input=feature.model_input,
            )
            for feature in held_out.features(order)
        ],
        predictions=predictions,
    )
