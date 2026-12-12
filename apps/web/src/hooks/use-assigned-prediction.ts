"use client";

import { useEffect, useRef, useState } from "react";

import { getErrorMessage, isAbortError } from "@/services/api/api-client";
import { requestAssignedComparison } from "@/services/api/prediction.service";
import type { AssignedRider, PredictionComparison, PredictionRequest } from "@/types/prediction";

export type AssignedPredictionState =
  | { status: "idle" }
  | { status: "loading"; previous: PredictionComparison | null }
  | { status: "success"; result: PredictionComparison }
  | { status: "error"; message: string };

/** Re-estimate the order whenever the rider or conditions change. Pass null to stop. */
export function useAssignedPrediction(request: PredictionRequest | null, rider: AssignedRider) {
  const [state, setState] = useState<AssignedPredictionState>({ status: "idle" });
  const latest = useRef({ request, rider });
  latest.current = { request, rider };
  const key = request ? JSON.stringify({ request, rider }) : null;

  useEffect(() => {
    const current = latest.current;
    if (!key || !current.request) {
      setState({ status: "idle" });
      return;
    }
    const controller = new AbortController();
    setState((previous) => ({
      status: "loading",
      previous: previous.status === "success" ? previous.result : previous.status === "loading" ? previous.previous : null,
    }));
    requestAssignedComparison({ ...current.request, rider: current.rider }, controller.signal)
      .then((result) => setState({ status: "success", result }))
      .catch((error: unknown) => {
        if (!isAbortError(error) && !controller.signal.aborted) {
          setState({ status: "error", message: getErrorMessage(error) });
        }
      });
    return () => controller.abort();
  }, [key]);

  return state;
}
