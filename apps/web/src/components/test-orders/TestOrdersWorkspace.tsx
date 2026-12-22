"use client";

import { Loader2, Search, TriangleAlert } from "lucide-react";
import { memo, useEffect, useRef, useState } from "react";

import { DeliveryMap } from "@/components/maps/DeliveryMap";
import { OverallRanking } from "@/components/test-orders/OverallRanking";
import { Notice } from "@/components/ui/Notice";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useMapEngine } from "@/hooks/use-map-engine";
import { useRowMotion } from "@/hooks/use-row-motion";
import { useOrderRoute, useTestOrderCheck, useTestOrders } from "@/hooks/use-test-orders";
import type { CheckedPrediction, OrderFeature, TestOrder, TestOrderCheck } from "@/services/api/test-orders.service";
import type { LatLng } from "@/types/location";

const FEATURE_LABELS: Record<string, string> = {
  Festival: "Festival",
  City: "Area type",
  order_hour: "Order hour",
  road_distance_km: "Road distance",
  Delivery_person_Ratings: "Rider rating",
  Vehicle_condition: "Vehicle condition",
  multiple_deliveries: "Other orders on trip",
  Weather_conditions: "Weather",
  Road_traffic_density: "Traffic",
};
const title = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

function featureValue({ name, value }: OrderFeature): string {
  if (value === null) return "Missing";
  if (name === "order_hour") return `${String(value).padStart(2, "0")}:00`;
  if (name === "road_distance_km") return `${Number(value).toFixed(1)} km`;
  return title(String(value));
}

// Shared, because creating a formatter for every row is slow.
const DAY_FORMAT = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const TIME_FORMAT = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: "UTC" });

/** Dataset times have no offset; show them as written. */
function orderTime(placedAt: string | null): string | null {
  if (!placedAt) return null;
  const date = new Date(`${placedAt}Z`);
  if (Number.isNaN(date.getTime())) return null;
  return `${DAY_FORMAT.format(date)}, ${TIME_FORMAT.format(date)}`;
}

const orderName = (order: TestOrder) => `Order ${order.order_id ?? order.index + 1}`;

/** Predicted minus actual, signed. */
function diff(error: number | null) {
  if (error === null) return "—";
  if (Math.abs(error) < 0.05) return "0.0";
  return `${error > 0 ? "+" : "−"}${Math.abs(error).toFixed(1)}`;
}

const miss = (prediction: CheckedPrediction) =>
  prediction.error_minutes === null ? Number.MAX_VALUE : Math.abs(prediction.error_minutes);

/** Closest to the actual time first; ties go to the better model overall. */
function rankByError(predictions: CheckedPrediction[]) {
  return [...predictions].sort(
    (a, b) => miss(a) - miss(b) || (a.test_mae ?? Number.MAX_VALUE) - (b.test_mae ?? Number.MAX_VALUE),
  );
}

function point(features: OrderFeature[], place: "Restaurant" | "Delivery_location"): LatLng | null {
  const read = (axis: string) => features.find((feature) => feature.name === `${place}_${axis}`)?.value;
  const lat = read("latitude");
  const lng = read("longitude");
  return typeof lat === "number" && typeof lng === "number" ? { lat, lng } : null;
}

interface OrderRowProps {
  order: TestOrder;
  isSelected: boolean;
  onSelect: (index: number) => void;
}

/** Memoized, so loading more orders or picking one doesn't redraw the thousands already listed. */
const OrderRow = memo(function OrderRow({ order, isSelected, onSelect }: OrderRowProps) {
  return (
    <li>
      <button type="button" className="test-order-item" aria-pressed={isSelected} onClick={() => onSelect(order.index)}>
        <span className="test-order-main">
          <span className="test-order-when">{orderName(order)}</span>
          <span className="test-order-meta">
            {orderTime(order.placed_at)} · {Number(order.inputs.road_distance_km).toFixed(1)} km
          </span>
        </span>
        <span className="test-order-real">{order.actual_minutes} min</span>
      </button>
    </li>
  );
});

export function TestOrdersWorkspace() {
  const [searchText, setSearchText] = useState("");
  const search = useDebouncedValue(searchText, 300);
  const [selected, setSelected] = useState<number | null>(null);
  const { loaded, error, hasMore, loadMore, retry } = useTestOrders(search);
  const { check, error: checkError, isLoading } = useTestOrderCheck(selected);
  const listRef = useRef<HTMLUListElement | null>(null);
  const endRef = useRef<HTMLLIElement | null>(null);

  // Open the first order once, so the page never starts empty.
  useEffect(() => {
    if (loaded?.orders.length) setSelected((current) => current ?? loaded.orders[0].index);
  }, [loaded]);

  const loadedSearch = loaded?.search;
  useEffect(() => {
    listRef.current?.scrollTo({ top: 0 });
  }, [loadedSearch]);

  // Load the next orders shortly before the end of the list scrolls into view.
  useEffect(() => {
    if (!endRef.current || !hasMore || error) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) loadMore();
      },
      { root: listRef.current, rootMargin: "800px 0px" },
    );
    observer.observe(endRef.current);
    return () => observer.disconnect();
  }, [hasMore, loadMore, error]);

  return (
    <div className="container page predict-page test-orders-page">
      <header className="test-orders-header">
        <h1 className="page-heading">Test orders</h1>
        <OverallRanking orders={loaded?.total ?? null} />
      </header>

      <div className="predict-layout">
        <section className="config-card test-order-picker" aria-label="All test orders">
          <div className="input-with-icon">
            <Search className="input-icon" size={16} aria-hidden />
            <input
              className="input"
              type="search"
              aria-label="Search test orders"
              placeholder="ID, area, weather, traffic"
              value={searchText}
              maxLength={100}
              onChange={(event) => setSearchText(event.target.value)}
            />
          </div>

          <p className="test-order-meta" role="status">
            {loaded
              ? `${loaded.matched.toLocaleString("en-US")} ${loaded.matched === 1 ? "order" : "orders"}, with actual time`
              : "Loading"}
          </p>

          {error && (
            <Notice
              tone="error"
              action={
                <button type="button" className="button button-secondary" onClick={retry}>
                  Try again
                </button>
              }
            >
              {error}
            </Notice>
          )}
          {!loaded && !error && (
            <p className="test-order-loading">
              <Loader2 className="spin" size={16} aria-hidden /> Loading orders
            </p>
          )}
          {loaded && (
            <ul className="test-order-list" ref={listRef}>
              {loaded.orders.map((order) => (
                <OrderRow
                  key={order.index}
                  order={order}
                  isSelected={order.index === selected}
                  onSelect={setSelected}
                />
              ))}
              {hasMore && !error && (
                <li ref={endRef} className="test-order-loading">
                  <Loader2 className="spin" size={16} aria-hidden /> Loading more
                </li>
              )}
            </ul>
          )}
        </section>

        <div className="test-orders-output" aria-busy={isLoading}>
          {check ? (
            <OrderCheck check={check} isLoading={isLoading} />
          ) : checkError ? (
            <Notice tone="error">{checkError}</Notice>
          ) : (
            !error && (
              <p className="test-order-loading">
                <Loader2 className="spin" size={16} aria-hidden /> Running every model
              </p>
            )
          )}
        </div>
      </div>
    </div>
  );
}

/** The chosen order: the models ranked by how close they were, then its map, distance and model inputs. */
const OrderCheck = memo(function OrderCheck({ check, isLoading }: { check: TestOrderCheck; isLoading: boolean }) {
  const { order, features } = check;
  const engine = useMapEngine();
  const origin = point(features, "Restaurant");
  const destination = point(features, "Delivery_location");
  const { route, failed } = useOrderRoute(`test-order-${order.index}`, origin, destination);
  const ranked = rankByError(check.predictions);
  const rowRef = useRowMotion(ranked.map((prediction) => prediction.model_id));
  const inputs = features.filter((feature) => feature.model_input);

  return (
    <>
      <section className="result" aria-labelledby="test-order-result">
        <div className="result-headline">
          <h2 id="test-order-result" className="result-heading">
            Actual time
          </h2>
          <p className="result-time" key={order.index}>
            {order.actual_minutes}
            <span>min</span>
          </p>
        </div>

        <div className="result-details">
          <table className="result-table check-table">
            <caption>{orderName(order)}: models ranked by closest prediction, in minutes</caption>
            <thead>
              <tr>
                <th scope="col" className="result-rank">
                  #
                </th>
                <th scope="col">Model</th>
                <th scope="col" className="is-numeric">
                  Predicted
                </th>
                <th scope="col" className="is-numeric">
                  Difference
                </th>
              </tr>
            </thead>
            <tbody>
              {ranked.map((prediction, index) => (
                <tr
                  key={prediction.model_id}
                  ref={rowRef(prediction.model_id)}
                  aria-current={index === 0 ? "true" : undefined}
                >
                  <td className="result-rank">{index + 1}</td>
                  <th scope="row">
                    {prediction.model_name}
                    {prediction.selected && <span className="result-table-tag">Demo</span>}
                  </th>
                  <td className="is-numeric">
                    {/* A new key per order replays the fade, so changed numbers are noticed. */}
                    <span key={order.index} className="check-value">
                      {prediction.predicted_minutes === null ? "—" : prediction.predicted_minutes.toFixed(1)}
                    </span>
                  </td>
                  <td className="is-numeric check-diff">
                    <span key={order.index} className="check-value">
                      {diff(prediction.error_minutes)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {ranked.some((prediction) => prediction.detail) && (
            <p className="result-warning">
              <TriangleAlert size={16} aria-hidden />
              <span>{ranked.find((prediction) => prediction.detail)?.detail}</span>
            </p>
          )}
        </div>
      </section>

      <div className="test-order-detail">
        <section className="test-order-map" aria-label="Map and distance">
          <div className="test-order-map-canvas">
            {origin ? (
              <DeliveryMap
                engine={engine}
                restaurant={{ name: "Restaurant", latitude: origin.lat, longitude: origin.lng }}
                location={destination}
                route={route}
                anywhere
              />
            ) : null}
          </div>
          <p className="test-order-distance">
            <strong>{Number(order.inputs.road_distance_km).toFixed(1)} km</strong> by road
            {failed && " · route line unavailable"}
          </p>
        </section>

        <section className="config-card test-order-inputs" aria-labelledby="order-features">
          <h2 id="order-features" className="config-card-title">
            Input data
            {isLoading && <Loader2 className="spin" size={16} aria-label="Loading the next order" />}
          </h2>
          <dl className="feature-grid">
            {inputs.map((feature) => (
              <div key={feature.name}>
                <dt>{FEATURE_LABELS[feature.name] ?? feature.name}</dt>
                <dd>{featureValue(feature)}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </>
  );
});
