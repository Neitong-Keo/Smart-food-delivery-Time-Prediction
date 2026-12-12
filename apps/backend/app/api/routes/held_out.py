"""Predict test orders the models never saw and compare with their real delivery times."""

import logging
from math import isfinite
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Request, status

from app.schemas.held_out import (
    CheckedPrediction,
    HeldOutOrderListResponse,
    HeldOutOrderSchema,
    HeldOutPredictionResponse,
    Stage,
)
from app.services.prediction import ModelRegistry, PredictionUnavailableError
from app.services.prediction.held_out import HeldOutOrder, HeldOutOrders

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/test-orders", tags=["test orders"])

StageQuery = Annotated[Stage, Query(description="checkout: 4 inputs; assigned: also the rider and conditions.")]


def _registry(request: Request, stage: Stage) -> ModelRegistry:
    return request.app.state.assigned_models if stage == "assigned" else request.app.state.models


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
        placed_at=order.placed_at,
        inputs=order.inputs,
        actual_minutes=order.actual_minutes,
    )


@router.get("", response_model=HeldOutOrderListResponse)
def list_test_orders(
    request: Request,
    stage: StageQuery = "assigned",
    count: Annotated[int, Query(ge=1, le=100)] = 12,
    seed: Annotated[int, Query(ge=0, le=2**31 - 1)] = 0,
) -> HeldOutOrderListResponse:
    """A random pick of test orders. The same seed gives the same orders."""
    held_out = _held_out(_registry(request, stage))
    return HeldOutOrderListResponse(
        stage=stage,
        seed=seed,
        test_orders=len(held_out.inputs),
        complete_orders=len(held_out.complete),
        orders=[_schema(order) for order in held_out.sample(count, seed)],
    )


@router.get("/{index}/predictions", response_model=HeldOutPredictionResponse)
def predict_test_order(request: Request, index: int, stage: StageQuery = "assigned") -> HeldOutPredictionResponse:
    """Run every model on one test order now, and give each one's error against the real time."""
    registry = _registry(request, stage)
    order = _held_out(registry).get(index)
    if order is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="No complete test order with that index.")

    features = order.features()
    predictions = []
    for model in registry.models:
        minutes: float | None = None
        detail: str | None = None
        try:
            minutes = float(model.predictor.predict(features))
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
        stage=stage,
        model_status="live" if registry.selected.predictor.status == "live" else "demo",
        order=_schema(order),
        predictions=predictions,
    )
