"use client";

import { useEffect, useState } from "react";

import { getErrorMessage, isAbortError } from "@/services/api/api-client";
import {
  checkTestOrder,
  getTestOrders,
  type TestOrderCheck,
  type TestOrderList,
} from "@/services/api/test-orders.service";
import { computeRoadRoute } from "@/services/maps/routing.service";
import type { LatLng, RouteSummary } from "@/types/location";

/** One page of the test orders. The last page stays on screen while the next one loads. */
export function useTestOrders(page: number, search: string) {
  const [list, setList] = useState<TestOrderList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setError(null);
    getTestOrders(page, search, controller.signal)
      .then(setList)
      .catch((reason: unknown) => {
        if (!isAbortError(reason)) setError(getErrorMessage(reason));
      });
    return () => controller.abort();
  }, [page, search, attempt]);

  return { list, error, retry: () => setAttempt((value) => value + 1) };
}

/** Every model's live prediction for the chosen order. The last one stays while the next loads. */
export function useTestOrderCheck(index: number | null) {
  const [check, setCheck] = useState<TestOrderCheck | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (index === null) return;
    const controller = new AbortController();
    setError(null);
    checkTestOrder(index, controller.signal)
      .then(setCheck)
      .catch((reason: unknown) => {
        if (isAbortError(reason)) return;
        setCheck(null);
        setError(getErrorMessage(reason));
      });
    return () => controller.abort();
  }, [index]);

  return { check, error, isLoading: index !== null && !error && check?.order.index !== index };
}

/** The road route to draw for an order. Its distance isn't used: the dataset has the recorded one. */
export function useOrderRoute(key: string | null, origin: LatLng | null, destination: LatLng | null) {
  const [route, setRoute] = useState<RouteSummary | null>(null);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const originLat = origin?.lat;
  const originLng = origin?.lng;
  const destinationLat = destination?.lat;
  const destinationLng = destination?.lng;

  useEffect(() => {
    if (
      !key ||
      originLat === undefined ||
      originLng === undefined ||
      destinationLat === undefined ||
      destinationLng === undefined
    ) {
      return;
    }
    const controller = new AbortController();
    computeRoadRoute(
      key,
      { lat: originLat, lng: originLng },
      { lat: destinationLat, lng: destinationLng },
      controller.signal,
    )
      .then((result) => {
        if (!controller.signal.aborted) setRoute(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailedKey(key);
      });
    return () => controller.abort();
  }, [key, originLat, originLng, destinationLat, destinationLng]);

  return { route: route?.key === key ? route : null, failed: key !== null && failedKey === key };
}
