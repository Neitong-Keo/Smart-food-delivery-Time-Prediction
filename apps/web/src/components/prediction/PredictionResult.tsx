"use client";

import { FlaskConical, Loader2, TriangleAlert } from "lucide-react";
import Link from "next/link";

import { formatClock } from "@/lib/format";
import type { PredictionResponse } from "@/types/prediction";

interface PredictionResultProps {
  /** The estimate for the order and its assigned rider. */
  result: PredictionResponse | null;
  isUpdating: boolean;
  error: string | null;
  /** When the order was placed, with its UTC offset. */
  placedAt: string;
  timeZone?: string | null;
}

export function PredictionResult({
  result,
  isUpdating,
  error,
  placedAt,
  timeZone,
}: PredictionResultProps) {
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
            <Loader2 className="spin" size={18} aria-hidden /> Estimating the delivery time
          </p>
        ) : (
          <p className="result-loading">The estimate appears once the road route is ready.</p>
        )}
      </section>
    );
  }

  const minutes = result.predicted_delivery_time_minutes;
  const placed = new Date(placedAt);
  const arrival = new Date(placed.getTime() + minutes * 60_000);
  const isDemo = result.model_status === "demo";

  return (
    <section className="result result-single" aria-labelledby="result-heading" aria-busy={isUpdating}>
      <div className="result-headline">
        <h2 id="result-heading" className="result-heading">
          Estimated delivery time
          {isUpdating && <Loader2 className="spin" size={16} aria-label="Updating" />}
        </h2>
        <p className="result-time" aria-live="polite" key={minutes}>
          {minutes}
          <span>{minutes === 1 ? "minute" : "minutes"}</span>
        </p>
        <p className="result-arrival">
          Ordered {formatClock(placed, timeZone)}, arrives ≈ {formatClock(arrival, timeZone)}
        </p>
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

      <div className="result-actions">
        <Link href="/restaurants" className="button button-primary">
          Order again
        </Link>
      </div>
    </section>
  );
}
