"use client";

import { Check, FlaskConical, Loader2, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useLayoutEffect, useRef } from "react";

import { formatClock, formatMinutes } from "@/lib/format";
import { accuracyOf, rankPredictions } from "@/lib/rank-models";
import type { PredictionComparison } from "@/types/prediction";

export type SaveState = "idle" | "saving" | "saved" | "failed";

interface PredictionResultProps {
  /** Predictions for the current stage: checkout, or rider assigned. */
  result: PredictionComparison | null;
  /** Checkout predictions, to show how much the rider changed each one. */
  checkout: PredictionComparison | null;
  riderAssigned: boolean;
  isUpdating: boolean;
  error: string | null;
  /** When the order was placed, with its UTC offset. */
  placedAt: string;
  timeZone?: string | null;
  saveState: SaveState;
  onSave: () => void;
  onNewOrder: () => void;
}

function signed(value: number) {
  if (value === 0) return "±0";
  return `${value > 0 ? "+" : "−"}${Math.abs(value)}`;
}

/** Slide a row from its old place to its new one when its rank changes. */
function useRowMotion(order: string[]) {
  const rows = useRef(new Map<string, HTMLTableRowElement>());
  const last = useRef(new Map<string, { top: number; rank: number }>());

  useLayoutEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    rows.current.forEach((row, id) => {
      const now = { top: row.offsetTop, rank: order.indexOf(id) };
      const before = last.current.get(id);
      last.current.set(id, now);
      if (!before || reduce || before.rank === now.rank) return;
      row.animate([{ transform: `translateY(${before.top - now.top}px)` }, { transform: "translateY(0)" }], {
        duration: 480,
        easing: "cubic-bezier(0.22, 0.8, 0.28, 1)",
      });
    });
  });

  return (id: string) => (row: HTMLTableRowElement | null) => {
    if (row) rows.current.set(id, row);
    else rows.current.delete(id);
  };
}

export function PredictionResult({
  result,
  checkout,
  riderAssigned,
  isUpdating,
  error,
  placedAt,
  timeZone,
  saveState,
  onSave,
  onNewOrder,
}: PredictionResultProps) {
  const ranked = result ? rankPredictions(result.predictions) : [];
  const rowRef = useRowMotion(ranked.map((prediction) => prediction.model_id));

  if (!result) {
    return (
      <section className="result result-empty" aria-busy={!error}>
        {error ? (
          <p className="result-warning">
            <TriangleAlert size={16} aria-hidden />
            <span>{error}</span>
          </p>
        ) : isUpdating ? (
          <p className="result-loading">
            <Loader2 className="spin" size={18} aria-hidden /> Running every model
          </p>
        ) : (
          <p className="result-loading">The estimate appears once the road route is ready.</p>
        )}
      </section>
    );
  }

  const best = ranked[0];
  const similarOrders = result.similar_orders ?? null;
  const minutes = best.predicted_delivery_time_minutes;
  const placed = new Date(placedAt);
  const arrival = minutes !== null ? new Date(placed.getTime() + minutes * 60_000) : null;
  const isDemo = result.model_status === "demo";
  const comparable = result.predictions.length > 1;
  const checkoutMinutes = (modelId: string) =>
    checkout?.predictions.find((prediction) => prediction.model_id === modelId)?.predicted_delivery_time_minutes ?? null;
  const bestCheckout = checkoutMinutes(best.model_id);
  const showChange = riderAssigned && checkout !== null;

  return (
    <section className="result" aria-labelledby="result-heading" aria-busy={isUpdating}>
      <div className="result-headline">
        <p className="result-stage">
          {riderAssigned ? "Rider assigned" : "At checkout"}
          {isUpdating && <Loader2 className="spin" size={14} aria-label="Updating" />}
        </p>
        <h2 id="result-heading" className="result-heading">
          {comparable ? `Best for this order: ${best.model_name}` : "Estimated delivery time"}
        </h2>
        {minutes !== null ? (
          <p className="result-time" aria-live="polite" key={`${best.model_id}-${minutes}`}>
            {minutes}
            <span>{minutes === 1 ? "minute" : "minutes"}</span>
          </p>
        ) : (
          <p className="result-arrival">{best.detail ?? "This model couldn't predict this order."}</p>
        )}
        {arrival && (
          <p className="result-arrival">
            Ordered {formatClock(placed, timeZone)}, arrives ≈ {formatClock(arrival, timeZone)}
          </p>
        )}
        {showChange && minutes !== null && bestCheckout !== null && (
          <p className="result-change">
            {signed(minutes - bestCheckout)} min vs checkout ({formatMinutes(bestCheckout)})
          </p>
        )}
        {isDemo && (
          <p className="result-status">
            <FlaskConical size={16} aria-hidden />
            <span>
              <strong>Demo rule</strong>, not a trained model.
            </span>
          </p>
        )}
        {error && (
          <p className="result-warning">
            <TriangleAlert size={16} aria-hidden />
            <span>{error}</span>
          </p>
        )}
        {result.warnings.map((issue) => (
          <p key={issue.code} className="result-warning">
            <TriangleAlert size={16} aria-hidden />
            <span>{issue.message}</span>
          </p>
        ))}
      </div>

      {comparable && (
        <div className="result-details">
          <table className="result-table">
            <caption>Ranked by accuracy</caption>
            <thead>
              <tr>
                <th scope="col" className="result-rank">
                  #
                </th>
                <th scope="col">Model</th>
                <th scope="col" className="is-numeric">
                  Predicted
                </th>
                {showChange && (
                  <th scope="col" className="is-numeric">
                    vs checkout
                  </th>
                )}
                <th scope="col" className="is-numeric">
                  Avg error
                </th>
              </tr>
            </thead>
            <tbody>
              {ranked.map((prediction, index) => {
                const before = checkoutMinutes(prediction.model_id);
                const now = prediction.predicted_delivery_time_minutes;
                return (
                  <tr
                    key={prediction.model_id}
                    ref={rowRef(prediction.model_id)}
                    aria-current={prediction === best ? "true" : undefined}
                  >
                    <td className="result-rank">{index + 1}</td>
                    <th scope="row">
                      {prediction.model_name}
                      {prediction === best && <span className="result-table-tag">Best</span>}
                    </th>
                    <td className="is-numeric">{now !== null ? formatMinutes(now) : "Unavailable"}</td>
                    {showChange && (
                      <td className="is-numeric result-delta">
                        {now !== null && before !== null ? signed(now - before) : "—"}
                      </td>
                    )}
                    <td className="is-numeric">
                      {accuracyOf(prediction) === null ? "—" : `${accuracyOf(prediction)!.toFixed(2)} min`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="compare-note">
            {similarOrders
              ? `Avg error: each model's mistake on the ${similarOrders} test orders most like this one. Lower ranks higher.`
              : "Avg error: each model's mistake on unseen test orders. Lower ranks higher."}
          </p>
        </div>
      )}

      <div className="result-actions">
        <button
          type="button"
          className="button button-primary"
          onClick={onSave}
          disabled={saveState === "saving" || saveState === "saved" || minutes === null}
        >
          {saveState === "saved" ? <Check size={16} aria-hidden /> : null}
          {saveState === "saved" ? "Saved" : "Save to history"}
        </button>
        <button type="button" className="button button-on-dark" onClick={onNewOrder}>
          New order
        </button>
        <Link href="/history" className="text-link result-history-link">
          History
        </Link>
        {saveState === "failed" && (
          <span className="result-saved" role="alert">
            Couldn&apos;t save to history.
          </span>
        )}
      </div>
    </section>
  );
}
