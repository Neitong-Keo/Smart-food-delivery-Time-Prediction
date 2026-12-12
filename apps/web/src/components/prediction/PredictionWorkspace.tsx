"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { RouteSteps } from "@/components/flow/RouteSteps";
import { WorkspaceSkeleton } from "@/components/flow/WorkspaceSkeleton";
import { DeliveryMap } from "@/components/maps/DeliveryMap";
import { OrderTimePicker } from "@/components/prediction/OrderTimePicker";
import { PredictionIssues } from "@/components/prediction/PredictionIssues";
import { PredictionResult, type SaveState } from "@/components/prediction/PredictionResult";
import { DEFAULT_RIDER, RiderControls } from "@/components/prediction/RiderControls";
import { Notice } from "@/components/ui/Notice";
import { useDeliveryDraft, type DeliveryDraft } from "@/hooks/use-delivery-draft";
import { useDeliveryRoute } from "@/hooks/use-delivery-route";
import { useLiveComparison, shownResult } from "@/hooks/use-live-comparison";
import { useMapEngine } from "@/hooks/use-map-engine";
import { usePredictionPreview } from "@/hooks/use-prediction-preview";
import { useRestaurant } from "@/hooks/use-restaurants";
import { formatKm, toLocalIsoString } from "@/lib/format";
import { buildPredictionRequest } from "@/lib/prediction-request";
import { rankPredictions } from "@/lib/rank-models";
import { historyRepository } from "@/services/history/history.repository";
import type { AssignedRider } from "@/types/prediction";

type OrderDetails = Partial<Pick<DeliveryDraft, "isFestival" | "orderPlacedAt">>;

/** "Now", to the minute, so the live estimate refreshes once a minute rather than every render. */
function useCurrentMinute() {
  const read = () => {
    const now = new Date();
    now.setSeconds(0, 0);
    return toLocalIsoString(now);
  };
  const [minute, setMinute] = useState(read);
  useEffect(() => {
    const timer = window.setInterval(() => setMinute(read()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  return minute;
}

export function PredictionWorkspace() {
  const router = useRouter();
  const { draft, isHydrated, setOrderDetails, resetDraft } = useDeliveryDraft();
  const { restaurant, status, error, retry } = useRestaurant(isHydrated ? draft.restaurantId : null);
  const engine = useMapEngine();
  const { location } = draft;
  const { route, status: routeStatus, warning, retry: retryRoute } = useDeliveryRoute(restaurant, location);
  const [riderOn, setRiderOn] = useState(false);
  const [rider, setRider] = useState<AssignedRider>(DEFAULT_RIDER);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const now = useCurrentMinute();
  const routeReady = routeStatus === "ready" && route !== null;

  const preview = usePredictionPreview(
    restaurant && location && routeReady
      ? { restaurant, location, route, isFestival: draft.isFestival, orderPlacedAt: draft.orderPlacedAt }
      : null,
  );
  const isBlocked = preview?.can_predict === false;
  const placedAt = draft.orderPlacedAt ?? now;

  const request = useMemo(
    () =>
      restaurant && location && route && routeReady && !isBlocked
        ? buildPredictionRequest({ restaurant, location, route, isFestival: draft.isFestival }, placedAt)
        : null,
    [restaurant, location, route, routeReady, isBlocked, draft.isFestival, placedAt],
  );
  const checkout = useLiveComparison(request, null);
  const assigned = useLiveComparison(riderOn ? request : null, rider);
  const active = riderOn ? assigned : checkout;

  // Any change makes a saved result stale, so it can be saved again.
  const activeKey = JSON.stringify({ request, rider: riderOn ? rider : null });
  useEffect(() => setSaveState("idle"), [activeKey]);

  if (!isHydrated || (draft.restaurantId && status === "loading")) {
    return (
      <div className="container page">
        <RouteSteps current="prediction" />
        <WorkspaceSkeleton />
      </div>
    );
  }

  if (!draft.restaurantId || !location) {
    const needsRestaurant = !draft.restaurantId;
    return (
      <div className="container page">
        <RouteSteps current="prediction" />
        <div className="empty-state">
          <h1 className="page-heading">
            {needsRestaurant ? "Choose a restaurant first" : "Set a delivery location first"}
          </h1>
          <Link href={needsRestaurant ? "/restaurants" : "/delivery"} className="button button-primary">
            {needsRestaurant ? "Browse restaurants" : "Set delivery location"}
          </Link>
        </div>
      </div>
    );
  }

  if (!restaurant) {
    return (
      <div className="container page">
        <RouteSteps current="prediction" />
        <Notice
          tone="error"
          title="This restaurant couldn't be loaded"
          action={
            <button type="button" className="button button-secondary" onClick={retry}>
              Try again
            </button>
          }
        >
          {error}
        </Notice>
      </div>
    );
  }

  const updateOrder = (details: OrderDetails) => setOrderDetails(details);
  const result = shownResult(active);
  const city = typeof preview?.model_input.City === "string" ? preview.model_input.City : null;

  const save = async () => {
    const best = result ? rankPredictions(result.predictions)[0] : null;
    if (!result || !route || !best?.predicted_delivery_time_minutes) return;
    setSaveState("saving");
    try {
      await historyRepository.add({
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        restaurantImageUrl: restaurant.image_url,
        destination: location.address,
        distanceKm: route.distanceKm,
        mapsDurationMinutes: route.durationMinutes,
        predictedMinutes: best.predicted_delivery_time_minutes,
        modelStatus: result.model_status,
        modelName: result.predictions.length > 1 ? best.model_name : undefined,
        outsideTrainingRange: result.warnings.length > 0,
      });
      setSaveState("saved");
    } catch {
      setSaveState("failed");
    }
  };

  const startNewOrder = () => {
    resetDraft();
    router.push("/restaurants");
  };

  return (
    <div className="container page predict-page">
      <RouteSteps current="prediction" />

      <div className="predict-layout">
        <div className="predict-config">
          <section className="config-card" aria-label="Order">
            <div className="trip-line">
              <span className="trip-line-name">{restaurant.name}</span>
              <ArrowRight size={14} aria-hidden />
              <span className="trip-line-name">{location.address}</span>
            </div>
            <p className="trip-line-meta">
              {route && routeReady ? `${formatKm(route.distanceKm)} by road` : "Finding the road route"}
              {city ? ` · ${city}` : ""} ·{" "}
              <Link href="/delivery" className="text-link">
                Change
              </Link>
            </p>

            {warning && (
              <Notice
                tone="warning"
                action={
                  <button type="button" className="button button-secondary" onClick={retryRoute}>
                    Try again
                  </button>
                }
              >
                {warning}
              </Notice>
            )}

            <OrderTimePicker
              value={draft.orderPlacedAt}
              timeZone={restaurant.time_zone}
              onChange={(orderPlacedAt) => updateOrder({ orderPlacedAt })}
            />

            <label className="check-row">
              <input
                type="checkbox"
                checked={draft.isFestival}
                onChange={(event) => updateOrder({ isFestival: event.target.checked })}
              />
              During a festival
            </label>
          </section>

          <RiderControls rider={rider} onChange={setRider} enabled={riderOn} onToggle={setRiderOn} />

          {/* Range warnings appear with the result; only a refusal belongs here. */}
          {preview && <PredictionIssues issues={preview.issues.filter((issue) => issue.severity === "blocked")} />}
          {isBlocked && (
            <Link href="/delivery" className="button button-primary button-block">
              Change delivery location
            </Link>
          )}
        </div>

        <div className="predict-output">
          {!isBlocked && (
            <PredictionResult
              result={result}
              checkout={riderOn ? shownResult(checkout) : null}
              riderAssigned={riderOn}
              isUpdating={active.status === "loading"}
              error={active.status === "error" ? active.message : null}
              placedAt={placedAt}
              timeZone={restaurant.time_zone}
              saveState={saveState}
              onSave={() => void save()}
              onNewOrder={startNewOrder}
            />
          )}
          <div className="predict-map">
            <DeliveryMap engine={engine} restaurant={restaurant} location={location} route={route} />
          </div>
        </div>
      </div>
    </div>
  );
}
