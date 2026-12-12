"use client";

import { Bike, Loader2 } from "lucide-react";
import Link from "next/link";
import { useId, useMemo, useState } from "react";

import { useAssignedPrediction } from "@/hooks/use-assigned-prediction";
import { formatMinutes } from "@/lib/format";
import { buildPredictionRequest, type PredictionInput } from "@/lib/prediction-request";
import {
  TRAFFIC_OPTIONS,
  WEATHER_OPTIONS,
  type AssignedRider,
  type ModelPrediction,
  type PredictionComparison,
} from "@/types/prediction";

interface RiderAssignmentProps {
  input: PredictionInput;
  /** The checkout estimate's order time, so both estimates describe the same order. */
  placedAt: string;
  checkout: PredictionComparison;
  /** Model chosen in the model picker. */
  modelId: string;
}

// Ratings 2.5 to 5.0 cover all but a handful of training orders.
const RATINGS = Array.from({ length: 26 }, (_, index) => (25 + index) / 10);
// The training orders only have vehicle condition scores 0 to 2.
const VEHICLE_CONDITIONS = [0, 1, 2];
const EXTRA_DELIVERIES = [0, 1, 2, 3];
const DEFAULT_RIDER: AssignedRider = {
  rating: 4.7,
  vehicle_condition: 1,
  extra_deliveries: 1,
  weather: "sunny",
  traffic: "low",
};

const label = (value: string) => (value[0].toUpperCase() + value.slice(1)).replace("Sandstorms", "Sandstorm");

function pick(result: PredictionComparison, modelId: string): ModelPrediction | undefined {
  return (
    result.predictions.find((prediction) => prediction.model_id === modelId) ??
    result.predictions.find((prediction) => prediction.selected)
  );
}

/** Step two of the order: a rider accepts it, so the estimate can use the rider and conditions. */
export function RiderAssignment({ input, placedAt, checkout, modelId }: RiderAssignmentProps) {
  const id = useId();
  const [rider, setRider] = useState<AssignedRider>(DEFAULT_RIDER);
  const { restaurant, location, route, isFestival } = input;
  const request = useMemo(
    () => buildPredictionRequest({ restaurant, location, route, isFestival }, placedAt),
    [restaurant, location, route, isFestival, placedAt],
  );
  const state = useAssignedPrediction(request, rider);
  const update = (change: Partial<AssignedRider>) => setRider((current) => ({ ...current, ...change }));

  const result = state.status === "success" ? state.result : state.status === "loading" ? state.previous : null;
  const assigned = result ? pick(result, modelId) : undefined;
  const before = pick(checkout, assigned?.model_id ?? modelId);
  const minutes = assigned?.predicted_delivery_time_minutes ?? null;
  const checkoutMinutes = before?.predicted_delivery_time_minutes ?? null;
  const change = minutes !== null && checkoutMinutes !== null ? minutes - checkoutMinutes : null;

  return (
    <section className="rider-assignment" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="rider-assignment-title">
        <Bike size={18} aria-hidden /> Rider assigned
      </h2>
      <p className="field-hint">
        Once a rider accepts the order, the app knows the rider, the other orders on the trip, and the weather and
        traffic right now. The estimate updates with them.
      </p>

      <div className="rider-fields">
        <label className="field">
          <span className="field-label">Rider rating</span>
          <select
            className="select-input"
            value={rider.rating}
            onChange={(event) => update({ rating: Number(event.target.value) })}
          >
            {RATINGS.map((value) => (
              <option key={value} value={value}>
                {value.toFixed(1)} out of 5
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Weather</span>
          <select
            className="select-input"
            value={rider.weather}
            onChange={(event) => update({ weather: event.target.value as AssignedRider["weather"] })}
          >
            {WEATHER_OPTIONS.map((value) => (
              <option key={value} value={value}>
                {label(value)}
              </option>
            ))}
          </select>
        </label>
      </div>

      <fieldset className="order-type-group">
        <legend>Traffic</legend>
        <div className="segmented">
          {TRAFFIC_OPTIONS.map((value) => (
            <label key={value} className="segment">
              <input
                type="radio"
                name={`${id}-traffic`}
                checked={rider.traffic === value}
                onChange={() => update({ traffic: value })}
              />
              <span>{label(value)}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="order-type-group">
        <legend>Other orders on the same trip</legend>
        <div className="segmented">
          {EXTRA_DELIVERIES.map((value) => (
            <label key={value} className="segment">
              <input
                type="radio"
                name={`${id}-deliveries`}
                checked={rider.extra_deliveries === value}
                onChange={() => update({ extra_deliveries: value })}
              />
              <span>{value}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="order-type-group">
        <legend>Vehicle condition</legend>
        <div className="segmented segmented-3">
          {VEHICLE_CONDITIONS.map((value) => (
            <label key={value} className="segment">
              <input
                type="radio"
                name={`${id}-vehicle`}
                checked={rider.vehicle_condition === value}
                onChange={() => update({ vehicle_condition: value })}
              />
              <span>{value}</span>
            </label>
          ))}
        </div>
        <p className="field-hint">The dataset&apos;s score. Riders with a 0 were the slowest.</p>
      </fieldset>

      <div className="rider-estimate" aria-live="polite" aria-atomic="true">
        {state.status === "error" ? (
          <p className="field-hint">{state.message}</p>
        ) : minutes === null ? (
          <p className="rider-estimate-time">
            <Loader2 className="spin" size={18} aria-hidden /> Updating the estimate
          </p>
        ) : (
          <>
            <p className="rider-estimate-time">
              Updated estimate <strong>{formatMinutes(minutes)}</strong>
              {state.status === "loading" && <Loader2 className="spin" size={16} aria-label="Updating" />}
            </p>
            {change !== null && (
              <p className="field-hint">
                {change === 0
                  ? "Same as"
                  : `${change > 0 ? "+" : "−"}${formatMinutes(Math.abs(change))} compared with`}{" "}
                the checkout estimate of {formatMinutes(checkoutMinutes!)}
                {assigned && result && result.predictions.length > 1 ? ` (${assigned.model_name})` : ""}.
                {assigned?.test_mae != null && before?.test_mae != null && (
                  <>
                    {" "}
                    Average error on test orders: {assigned.test_mae.toFixed(1)} min, against{" "}
                    {before.test_mae.toFixed(1)} at checkout.
                  </>
                )}
              </p>
            )}
            {result?.model_status === "demo" && (
              <p className="field-hint">
                Demo rule: rider details change nothing until the API runs with the trained models.
              </p>
            )}
          </>
        )}
        <p className="field-hint">
          The rider&apos;s age and ID aren&apos;t used.{" "}
          <Link href="/technical/training#left-out-title" className="text-link">
            Why some inputs are left out
          </Link>
        </p>
      </div>
    </section>
  );
}
