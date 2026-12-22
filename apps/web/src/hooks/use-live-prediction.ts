"use client";

import { useEffect, useRef, useState } from "react";

import { getErrorMessage, isAbortError } from "@/services/api/api-client";
import { requestPrediction } from "@/services/api/prediction.service";
import type { AssignedRider, PredictionRequest, PredictionResponse } from "@/types/prediction";

export type LivePrediction =
  | { status: "idle" }
  | { status: "loading"; previous: PredictionResponse | null }
  | { status: "success"; result: PredictionResponse }
  | { status: "error"; message: string };

/** The latest result to show, kept on screen while the next one loads. */
export function shownResult(state: LivePrediction): PredictionResponse | null {
  if (state.status === "success") return state.result;
  if (state.status === "loading") return state.previous;
  return null;
}

/**
 * Update the estimate whenever the order or the assigned rider changes.
 * Pass a null request to stop: the model only predicts with both.
 */
export function useLivePrediction(request: PredictionRequest | null, rider: AssignedRider) {
  const [state, setState] = useState<LivePrediction>({ status: "idle" });
  const latest = useRef({ request, rider });
  latest.current = { request, rider };
  const key = request ? JSON.stringify({ request, rider }) : null;

  useEffect(() => {
    if (!key) {
      setState({ status: "idle" });
      return;
    }
    const controller = new AbortController();
    setState((previous) => ({ status: "loading", previous: shownResult(previous) }));
    // A short pause so quick clicks through the options send one request, not one each.
    const timer = window.setTimeout(() => {
      const { request: current, rider: currentRider } = latest.current;
      if (!current) return;
      requestPrediction({ ...current, rider: currentRider }, controller.signal)
        .then((result) => setState({ status: "success", result }))
        .catch((error: unknown) => {
          if (!isAbortError(error) && !controller.signal.aborted) {
            setState({ status: "error", message: getErrorMessage(error) });
          }
        });
    }, 150);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [key]);

  return state;
}
