"use client";

import { useEffect, useRef, useState } from "react";

import { getErrorMessage, isAbortError } from "@/services/api/api-client";
import { requestAssignedComparison, requestComparison } from "@/services/api/prediction.service";
import type { AssignedRider, PredictionComparison, PredictionRequest } from "@/types/prediction";

export type LiveComparison =
  | { status: "idle" }
  | { status: "loading"; previous: PredictionComparison | null }
  | { status: "success"; result: PredictionComparison }
  | { status: "error"; message: string };

/** The latest result to show, kept on screen while the next one loads. */
export function shownResult(state: LiveComparison): PredictionComparison | null {
  if (state.status === "success") return state.result;
  if (state.status === "loading") return state.previous;
  return null;
}

/**
 * Re-run every model whenever the order (or the rider) changes. With a rider, the
 * rider-assigned models answer; without one, the checkout models. Pass a null request to stop.
 */
export function useLiveComparison(request: PredictionRequest | null, rider: AssignedRider | null) {
  const [state, setState] = useState<LiveComparison>({ status: "idle" });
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
      const call = currentRider
        ? requestAssignedComparison({ ...current, rider: currentRider }, controller.signal)
        : requestComparison(current, controller.signal);
      call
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
