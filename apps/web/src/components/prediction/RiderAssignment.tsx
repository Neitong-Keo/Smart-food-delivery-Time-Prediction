"use client";

import { Bike, Loader2 } from "lucide-react";
import { useId, useMemo, useState } from "react";

import { Select } from "@/components/ui/Select";
import { useAssignedPrediction } from "@/hooks/use-assigned-prediction";
import { formatMinutes } from "@/lib/format";
import { buildPredictionRequest, type PredictionInput } from "@/lib/prediction-request";
import { rankPredictions } from "@/lib/rank-models";
import { TRAFFIC_OPTIONS, WEATHER_OPTIONS, type AssignedRider, type PredictionComparison } from "@/types/prediction";

interface RiderAssignmentProps {
  input: PredictionInput;
  /** The checkout estimate's order time, so both estimates describe the same order. */
  placedAt: string;
  checkout: PredictionComparison;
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

/** Step two of the order: a rider accepts it, so the estimate can use the rider and conditions. */
export function RiderAssignment({ input, placedAt, checkout }: RiderAssignmentProps) {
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
  // The best rider-assigned model, compared with the same model at checkout.
  const assigned = result ? rankPredictions(result.predictions)[0] : undefined;
  const before =
    checkout.predictions.find((prediction) => prediction.model_id === assigned?.model_id) ??
    rankPredictions(checkout.predictions)[0];
  const minutes = assigned?.predicted_delivery_time_minutes ?? null;
  const checkoutMinutes = before?.predicted_delivery_time_minutes ?? null;
  const change = minutes !== null && checkoutMinutes !== null ? minutes - checkoutMinutes : null;

  return (
    <section className="rider-assignment" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="rider-assignment-title">
        <Bike size={18} aria-hidden /> Rider assigned
      </h2>
      <p className="field-hint">Change these to update the estimate.</p>

      <div className="rider-fields">
        <div className="field">
          <label htmlFor={`${id}-rating`} className="field-label">
            Rider rating
          </label>
          <Select
            id={`${id}-rating`}
            value={rider.rating}
            options={RATINGS.map((value) => ({ value, label: value.toFixed(1) }))}
            onChange={(rating) => update({ rating })}
          />
        </div>
        <div className="field">
          <label htmlFor={`${id}-weather`} className="field-label">
            Weather
          </label>
          <Select
            id={`${id}-weather`}
            value={rider.weather}
            options={WEATHER_OPTIONS.map((value) => ({ value, label: label(value) }))}
            onChange={(weather) => update({ weather })}
          />
        </div>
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
        <legend>Other orders on the trip</legend>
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
        <legend>Vehicle condition (0 = worst)</legend>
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
              {assigned && result && result.predictions.length > 1 && (
                <span className="field-hint">{assigned.model_name}</span>
              )}
              {state.status === "loading" && <Loader2 className="spin" size={16} aria-label="Updating" />}
            </p>
            {change !== null && (
              <p className="field-hint">
                {change === 0 ? "Same as" : `${change > 0 ? "+" : "−"}${formatMinutes(Math.abs(change))} vs`} checkout
                ({formatMinutes(checkoutMinutes!)})
                {assigned?.test_mae != null && before?.test_mae != null
                  ? ` · Test MAE ${assigned.test_mae.toFixed(1)} vs ${before.test_mae.toFixed(1)} min`
                  : ""}
              </p>
            )}
            {result?.model_status === "demo" && (
              <p className="field-hint">Demo rule: start the API in model mode to use rider details.</p>
            )}
          </>
        )}
      </div>
    </section>
  );
}
