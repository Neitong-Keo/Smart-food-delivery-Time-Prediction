"use client";

import { MapPin } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";

import { RouteSteps } from "@/components/flow/RouteSteps";
import { WorkspaceSkeleton } from "@/components/flow/WorkspaceSkeleton";
import { DeliveryMap } from "@/components/maps/DeliveryMap";
import { ManualLocation } from "@/components/maps/ManualLocation";
import { MapStatusNotice } from "@/components/maps/MapStatusNotice";
import { PlaceSearch } from "@/components/maps/PlaceSearch";
import { OrderTimePicker } from "@/components/prediction/OrderTimePicker";
import { PredictionIssues } from "@/components/prediction/PredictionIssues";
import { PredictionResult, type SaveState } from "@/components/prediction/PredictionResult";
import { DEFAULT_RIDER, RiderControls } from "@/components/prediction/RiderControls";
import { DishTag } from "@/components/restaurants/DishTag";
import { RestaurantImage } from "@/components/restaurants/RestaurantImage";
import { Notice } from "@/components/ui/Notice";
import { useDeliveryDraft, type DeliveryDraft } from "@/hooks/use-delivery-draft";
import { useDeliveryLocation } from "@/hooks/use-delivery-location";
import { useDeliveryRoute } from "@/hooks/use-delivery-route";
import { shownResult, useLivePrediction } from "@/hooks/use-live-prediction";
import { useMapEngine } from "@/hooks/use-map-engine";
import { usePredictionPreview } from "@/hooks/use-prediction-preview";
import { useRestaurant } from "@/hooks/use-restaurants";
import { formatKm, toLocalIsoString } from "@/lib/format";
import { buildPredictionRequest } from "@/lib/prediction-request";
import { historyRepository } from "@/services/history/history.repository";
import type { LatLng } from "@/types/location";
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
  const delivery = useDeliveryLocation();
  const { pickPoint, reportOutside } = delivery;
  const handleMapPick = useCallback(
    (point: LatLng, source: "map" | "drag") => void pickPoint(point, source),
    [pickPoint],
  );
  const { route, status: routeStatus, warning, retry: retryRoute } = useDeliveryRoute(restaurant, location);
  const [rider, setRider] = useState<AssignedRider>(DEFAULT_RIDER);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const now = useCurrentMinute();
  const dish = restaurant?.menu.find((item) => item.id === draft.dishId);
  const orderType = dish?.kind;
  const routeReady = routeStatus === "ready" && route !== null;

  const preview = usePredictionPreview(
    restaurant && orderType && routeReady
      ? { restaurant, location, route, orderType, isFestival: draft.isFestival, orderPlacedAt: draft.orderPlacedAt }
      : null,
  );
  const isBlocked = preview?.can_predict === false;
  const placedAt = draft.orderPlacedAt ?? now;

  const request = useMemo(
    () =>
      restaurant && orderType && route && routeReady && !isBlocked
        ? buildPredictionRequest({ restaurant, location, route, orderType, isFestival: draft.isFestival }, placedAt)
        : null,
    [restaurant, location, route, orderType, routeReady, isBlocked, draft.isFestival, placedAt],
  );
  const active = useLivePrediction(request, rider);

  // Any change makes a saved result stale, so it can be saved again.
  const activeKey = JSON.stringify({ request, rider });
  useEffect(() => setSaveState("idle"), [activeKey]);

  if (!isHydrated || (draft.restaurantId && status === "loading")) {
    return (
      <div className="container page">
        <RouteSteps current="prediction" />
        <WorkspaceSkeleton />
      </div>
    );
  }

  const menuHref = `/restaurants/${encodeURIComponent(draft.restaurantId ?? "")}`;

  if (!draft.restaurantId || (restaurant && !dish)) {
    const needsRestaurant = !draft.restaurantId;
    return (
      <div className="container page">
        <RouteSteps current="prediction" />
        <div className="empty-state">
          <h1 className="page-heading">
            {needsRestaurant ? "Choose a restaurant first" : "Choose a dish first"}
          </h1>
          <Link href={needsRestaurant ? "/restaurants" : menuHref} className="button button-primary">
            {needsRestaurant ? "Browse restaurants" : "See the menu"}
          </Link>
        </div>
      </div>
    );
  }

  if (!restaurant || !dish) {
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

  const save = async () => {
    if (!result || !route) return;
    setSaveState("saving");
    try {
      await historyRepository.add({
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        restaurantImageUrl: dish.image_url,
        dishName: dish.name,
        destination: location.address,
        distanceKm: route.distanceKm,
        mapsDurationMinutes: route.durationMinutes,
        predictedMinutes: result.predicted_delivery_time_minutes,
        modelStatus: result.model_status,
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
            <div className="origin-row">
              <RestaurantImage src={dish.image_url} alt="" className="origin-photo" size={56} />
              <div className="origin-copy">
                <p className="origin-name">
                  {dish.name} <DishTag kind={dish.kind} />
                </p>
                <p className="origin-address">from {restaurant.name}</p>
              </div>
              <Link href={menuHref} className="text-link">
                Change
              </Link>
            </div>

            <div className="destination">
              <MapPin size={18} aria-hidden />
              <div>
                <p className="destination-label">
                  {delivery.isResolving ? "Finding the address" : "Delivering to"}
                </p>
                <p className="destination-address">{location.address}</p>
                <p className="destination-label">
                  {route && routeReady
                    ? `${formatKm(route.distanceKm)} by road`
                    : routeStatus === "error"
                      ? "No road route"
                      : "Finding the road route"}
                </p>
              </div>
            </div>

            <PlaceSearch
              near={{ lat: restaurant.latitude, lng: restaurant.longitude }}
              onSelect={delivery.pickResolved}
              onError={delivery.setError}
            />
            {engine.status === "ready" && (
              <p className="map-hint">Or click the map or drag the pin to change the address.</p>
            )}
            <MapStatusNotice engine={engine} />
            {engine.status === "unavailable" && <ManualLocation onPick={pickPoint} />}
            {delivery.error && <Notice tone="warning">{delivery.error}</Notice>}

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
          </section>

          <details className="conditions">
            <summary>
              Trip conditions
              <span className="conditions-now">
                {rider.weather}, {rider.traffic} traffic, {rider.extra_deliveries} other{" "}
                {rider.extra_deliveries === 1 ? "order" : "orders"} on the trip
              </span>
            </summary>
            <section className="config-card" aria-label="Order time">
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
            <RiderControls rider={rider} onChange={setRider} />
          </details>

          <p className="map-hint">
            The kind of dish doesn&apos;t change the estimate. In the data, snacks, meals, drinks and buffets
            all took about the same time.
          </p>

          {/* Range warnings appear with the result; only a refusal belongs here. */}
          {preview && <PredictionIssues issues={preview.issues.filter((issue) => issue.severity === "blocked")} />}
        </div>

        <div className="predict-output">
          {!isBlocked && (
            <PredictionResult
              result={result}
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
            <DeliveryMap
              engine={engine}
              restaurant={restaurant}
              location={location}
              route={route}
              interactive
              onPick={handleMapPick}
              onOutside={reportOutside}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
