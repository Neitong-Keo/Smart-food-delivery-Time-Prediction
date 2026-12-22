"use client";

import { ChevronLeft, ChevronRight, Loader2, Search, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { DeliveryMap } from "@/components/maps/DeliveryMap";
import { Notice } from "@/components/ui/Notice";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useMapEngine } from "@/hooks/use-map-engine";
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
  ID: "Order ID",
  Delivery_person_ID: "Rider ID",
  order_id_conflict: "Duplicate order ID",
  Type_of_order: "Order type",
  Type_of_vehicle: "Vehicle type",
  Delivery_person_Age: "Rider age",
  order_timestamp: "Order placed",
  order_day_of_week: "Day of week",
  Restaurant_latitude: "Restaurant latitude",
  Restaurant_longitude: "Restaurant longitude",
  Delivery_location_latitude: "Customer latitude",
  Delivery_location_longitude: "Customer longitude",
  distance_km: "Straight-line distance",
  delivery_time_minutes: "Actual time (target)",
  long_delivery_review: "Over 60 minutes",
  route_duration_minutes: "Drive time, no traffic",
};
const UNITS: Record<string, string> = {
  road_distance_km: " km",
  distance_km: " km",
  delivery_time_minutes: " min",
  route_duration_minutes: " min",
};
const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const title = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

function featureValue({ name, value }: OrderFeature): string {
  if (value === null) return "Missing";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (name === "order_day_of_week") return WEEKDAYS[Number(value)] ?? String(value);
  if (name === "order_hour") return `${String(value).padStart(2, "0")}:00`;
  if (typeof value === "number") {
    const digits = name.endsWith("itude") ? 5 : 2;
    return value.toLocaleString("en-US", { maximumFractionDigits: digits }) + (UNITS[name] ?? "");
  }
  return name === "ID" || name === "Delivery_person_ID" ? value : title(value);
}

/** Dataset times have no offset; show them as written. */
function orderTime(placedAt: string | null): string | null {
  if (!placedAt) return null;
  const date = new Date(`${placedAt}Z`);
  if (Number.isNaN(date.getTime())) return null;
  const day = date.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const time = date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "UTC" });
  return `${day}, ${time}`;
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

export function TestOrdersWorkspace() {
  const [page, setPage] = useState(1);
  const [searchText, setSearchText] = useState("");
  const search = useDebouncedValue(searchText, 300);
  const [selected, setSelected] = useState<number | null>(null);
  const { list, error, retry } = useTestOrders(page, search);
  const { check, error: checkError, isLoading } = useTestOrderCheck(selected);
  const listRef = useRef<HTMLUListElement | null>(null);

  // Open the first order once, so the page never starts empty.
  useEffect(() => {
    if (list?.orders.length) setSelected((current) => current ?? list.orders[0].index);
    listRef.current?.scrollTo({ top: 0 });
  }, [list]);

  return (
    <div className="container page predict-page test-orders-page">
      <header className="test-orders-header">
        <h1 className="page-heading">Test orders</h1>
        <p className="page-intro">
          {list ? `${list.test_orders.toLocaleString("en-US")} orders` : "Orders"} the models never saw in training.
          Click one to compare each model&apos;s prediction with the actual delivery time.
        </p>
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
              onChange={(event) => {
                setSearchText(event.target.value);
                setPage(1);
              }}
            />
          </div>

          <p className="test-order-meta" role="status">
            {list ? `${list.matched_orders.toLocaleString("en-US")} ${list.matched_orders === 1 ? "order" : "orders"}, with actual time` : "Loading"}
          </p>

          {error ? (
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
          ) : !list ? (
            <p className="test-order-loading">
              <Loader2 className="spin" size={16} aria-hidden /> Loading orders
            </p>
          ) : (
            <ul className="test-order-list" ref={listRef}>
              {list.orders.map((order) => (
                <li key={order.index}>
                  <button
                    type="button"
                    className="test-order-item"
                    aria-pressed={order.index === selected}
                    onClick={() => setSelected(order.index)}
                  >
                    <span className="test-order-main">
                      <span className="test-order-when">{orderName(order)}</span>
                      <span className="test-order-meta">
                        {orderTime(order.placed_at)} · {Number(order.inputs.road_distance_km).toFixed(1)} km
                      </span>
                    </span>
                    <span className="test-order-real">{order.actual_minutes} min</span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {list && (
            <div className="test-order-pager">
              <button
                type="button"
                className="button button-secondary icon-button"
                aria-label="Previous page"
                disabled={page <= 1}
                onClick={() => setPage(page - 1)}
              >
                <ChevronLeft size={16} aria-hidden />
              </button>
              <span>
                Page {list.page} of {list.page_count}
              </span>
              <button
                type="button"
                className="button button-secondary icon-button"
                aria-label="Next page"
                disabled={page >= list.page_count}
                onClick={() => setPage(page + 1)}
              >
                <ChevronRight size={16} aria-hidden />
              </button>
            </div>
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

/** The chosen order: the models ranked by how close they were, then its map, distance and every feature. */
function OrderCheck({ check, isLoading }: { check: TestOrderCheck; isLoading: boolean }) {
  const { order, features } = check;
  const engine = useMapEngine();
  const origin = point(features, "Restaurant");
  const destination = point(features, "Delivery_location");
  const { route, failed } = useOrderRoute(`test-order-${order.index}`, origin, destination);
  const ranked = rankByError(check.predictions);
  const inputCount = features.filter((feature) => feature.model_input).length;

  return (
    <>
      <section className="result" aria-labelledby="test-order-result">
        <div className="result-headline">
          <h2 id="test-order-result" className="result-heading">
            Actual delivery time
          </h2>
          <p className="result-time" key={order.index}>
            {order.actual_minutes}
            <span>min</span>
          </p>
        </div>

        <div className="result-details">
          <table className="result-table check-table">
            <caption>Model ranking for this order, closest first, in minutes</caption>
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
                <th scope="col" className="is-numeric">
                  Avg error
                </th>
              </tr>
            </thead>
            <tbody>
              {ranked.map((prediction, index) => (
                <tr key={prediction.model_id} aria-current={index === 0 ? "true" : undefined}>
                  <td className="result-rank">{index + 1}</td>
                  <th scope="row">
                    {prediction.model_name}
                    {prediction.selected && <span className="result-table-tag">Demo</span>}
                  </th>
                  <td className="is-numeric">
                    {prediction.predicted_minutes === null ? "—" : prediction.predicted_minutes.toFixed(1)}
                  </td>
                  <td className="is-numeric check-diff">{diff(prediction.error_minutes)}</td>
                  <td className="is-numeric">{prediction.test_mae === null ? "—" : prediction.test_mae.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="compare-note">
            Avg error: how far off the model is on average over every test order. The demo uses the model tagged Demo.
          </p>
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

        <section className="config-card" aria-labelledby="order-features">
          <h2 id="order-features" className="config-card-title">
            {orderName(order)}
            {isLoading && <Loader2 className="spin" size={16} aria-label="Loading the next order" />}
          </h2>
          <p className="feature-legend">
            Highlighted: the {inputCount} features given to the models
          </p>
          <dl className="feature-grid">
            {features.map((feature) => (
              <div
                key={feature.name}
                className={feature.model_input ? "is-model-input" : undefined}
                title={feature.description ?? undefined}
              >
                <dt>{FEATURE_LABELS[feature.name] ?? feature.name}</dt>
                <dd>{featureValue(feature)}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </>
  );
}
