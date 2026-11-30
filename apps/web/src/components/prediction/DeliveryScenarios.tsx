"use client";

import { useEffect, useState } from "react";

import scenarioModel from "@/lib/delivery-scenarios.json";
import { TRAINING_HOURS_LABEL, zonedParts } from "@/lib/order-time";

interface DeliveryScenariosProps {
  distanceKm: number;
  area: string;
  festival: boolean;
  orderPlacedAt: string | null;
  timeZone?: string | null;
}

const drivers: Record<string, { effect: number; orders: number; rating: number | null }> = scenarioModel.drivers;
const effects: Record<keyof typeof scenarioModel.effects, Record<string, number>> = scenarioModel.effects;
const ratingModel = scenarioModel.rating;
const deliveryCounts = Object.keys(effects.deliveries);
const weatherOptions = Object.keys(effects.weather);
const trafficOptions = ["low", "medium", "high", "jam"].filter((level) => Object.hasOwn(effects.traffic, level));
const label = (value: string) => value[0].toUpperCase() + value.slice(1);
const formatRating = new Intl.NumberFormat("en", { minimumFractionDigits: 1, maximumFractionDigits: 2 }).format;

export function DeliveryScenarios({ distanceKm, area, festival, orderPlacedAt, timeZone }: DeliveryScenariosProps) {
  const [driver, setDriver] = useState("");
  const [ratingOverride, setRatingOverride] = useState("");
  const [deliveries, setDeliveries] = useState(deliveryCounts[0]);
  const [weather, setWeather] = useState("sunny");
  const [traffic, setTraffic] = useState(trafficOptions[0]);
  const [hour, setHour] = useState<number | null>(null);

  useEffect(() => {
    const update = () => setHour(zonedParts(orderPlacedAt ? new Date(orderPlacedAt) : new Date(), timeZone).hour);
    update();
    if (orderPlacedAt) return;
    const timer = window.setInterval(update, 15_000);
    return () => window.clearInterval(timer);
  }, [orderPlacedAt, timeZone]);

  const [minDistance, maxDistance] = scenarioModel.distanceRange;
  const supported =
    hour !== null && Object.hasOwn(effects.hour, hour) && Object.hasOwn(effects.area, area) &&
    distanceKm >= minDistance && distanceKm <= maxDistance;
  const selectedDriver = drivers[driver];
  const driverEffect = selectedDriver?.effect ?? scenarioModel.typicalDriver;
  const defaultRating = selectedDriver?.rating ?? ratingModel.typical;
  const rating = ratingOverride === "" ? defaultRating : Number(ratingOverride);
  const ratingEffect = (rating - ratingModel.center) * ratingModel.minutesPerPoint;
  const estimate = supported
    ? Math.max(1, Math.round(
      scenarioModel.intercept + distanceKm * scenarioModel.distancePerKm + effects.area[area] +
      effects.hour[hour] + effects.festival[festival ? "yes" : "no"] + effects.weather[weather] +
      effects.traffic[traffic] + effects.deliveries[deliveries] + driverEffect + ratingEffect,
    ))
    : null;
  const driverDifference = driverEffect - scenarioModel.typicalDriver;

  return (
    <details className="delivery-scenarios">
      <summary>Compare drivers and delivery conditions</summary>
      <p className="field-hint">
        Try a scenario using historical Bengaluru orders. The estimate uses your current route, order time,
        and festival setting. Additional deliveries means orders grouped into the same trip.
      </p>
      <div className="delivery-scenario-fields">
        <label className="field">
          <span className="field-label">Driver</span>
          <select className="select-input" value={driver} onChange={(event) => setDriver(event.target.value)}>
            <option value="">Typical Bengaluru driver</option>
            {Object.keys(drivers).map((id) => <option key={id} value={id}>{id}</option>)}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Rider rating</span>
          <select className="select-input" value={ratingOverride} onChange={(event) => setRatingOverride(event.target.value)}>
            <option value="">
              {selectedDriver?.rating == null ? "Typical rating" : "Driver’s historical rating"} ({formatRating(defaultRating)})
            </option>
            {ratingModel.options.map((value) => (
              <option key={value} value={value}>{formatRating(value)} out of 5</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Additional deliveries</span>
          <select className="select-input" value={deliveries} onChange={(event) => setDeliveries(event.target.value)}>
            {deliveryCounts.map((count) => <option key={count} value={count}>{count}</option>)}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Weather</span>
          <select className="select-input" value={weather} onChange={(event) => setWeather(event.target.value)}>
            {weatherOptions.map((value) => <option key={value} value={value}>{label(value)}</option>)}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Traffic</span>
          <select className="select-input" value={traffic} onChange={(event) => setTraffic(event.target.value)}>
            {trafficOptions.map((value) => <option key={value} value={value}>{label(value)}</option>)}
          </select>
        </label>
      </div>
      <div aria-live="polite" aria-atomic="true">
        {estimate === null ? (
          <p className="field-hint">
            This scenario model covers routes from {minDistance.toFixed(1)} to {maxDistance.toFixed(1)} km
            and orders placed from {TRAINING_HOURS_LABEL} local time.
          </p>
        ) : (
          <>
            <p className="delivery-scenario-estimate">Scenario ETA <strong>{estimate} min</strong></p>
            {selectedDriver && <p className="field-hint">
              {driverDifference >= 0 ? "+" : "−"}{Math.abs(driverDifference).toFixed(1)} min compared with a typical driver
              with the same rating and conditions. This profile is based on {selectedDriver.orders} past orders.
            </p>}
          </>
        )}
      </div>
    </details>
  );
}
