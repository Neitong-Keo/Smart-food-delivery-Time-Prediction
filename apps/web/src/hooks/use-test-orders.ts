"use client";

import { useCallback, useEffect, useState } from "react";

import { getErrorMessage, isAbortError } from "@/services/api/api-client";
import {
  checkTestOrder,
  getTestOrders,
  type TestOrder,
  type TestOrderCheck,
} from "@/services/api/test-orders.service";
import { computeRoadRoute } from "@/services/maps/routing.service";
import type { LatLng, RouteSummary } from "@/types/location";

interface LoadedOrders {
  search: string;
  /** The last page loaded. */
  page: number;
  pageCount: number;
  total: number;
  matched: number;
  orders: TestOrder[];
}

/** The test orders, loaded a page at a time as the list is scrolled. A new search starts over. */
export function useTestOrders(search: string) {
  const [request, setRequest] = useState({ search, page: 1 });
  const [loaded, setLoaded] = useState<LoadedOrders | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setRequest((current) => (current.search === search ? current : { search, page: 1 }));
  }, [search]);

  useEffect(() => {
    const controller = new AbortController();
    setError(null);
    getTestOrders(request.page, request.search, controller.signal)
      .then((list) => {
        if (controller.signal.aborted) return;
        setLoaded((current) => ({
          search: request.search,
          page: request.page,
          pageCount: list.page_count,
          total: list.test_orders,
          matched: list.matched_orders,
          orders: request.page > 1 && current ? [...current.orders, ...list.orders] : list.orders,
        }));
      })
      .catch((reason: unknown) => {
        if (!isAbortError(reason) && !controller.signal.aborted) setError(getErrorMessage(reason));
      });
    return () => controller.abort();
  }, [request, attempt]);

  const hasMore = loaded !== null && loaded.page < loaded.pageCount;
  // Ask for the next page only once the current one has arrived.
  const loadMore = useCallback(() => {
    setRequest((current) =>
      loaded && loaded.page < loaded.pageCount && loaded.search === current.search && loaded.page === current.page
        ? { ...current, page: current.page + 1 }
        : current,
    );
  }, [loaded]);

  return { loaded, error, hasMore, loadMore, retry: () => setAttempt((value) => value + 1) };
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
