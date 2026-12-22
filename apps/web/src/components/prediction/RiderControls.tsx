"use client";

import { Bike } from "lucide-react";
import { useId } from "react";

import { Select } from "@/components/ui/Select";
import { TRAFFIC_OPTIONS, WEATHER_OPTIONS, type AssignedRider } from "@/types/prediction";

// Ratings 2.5 to 5.0 cover all but a handful of training orders.
const RATINGS = Array.from({ length: 26 }, (_, index) => (25 + index) / 10);
// The training orders only have vehicle condition scores 0 to 2.
const VEHICLE_CONDITIONS = [0, 1, 2];
const EXTRA_DELIVERIES = [0, 1, 2, 3];

export const DEFAULT_RIDER: AssignedRider = {
  rating: 4.7,
  vehicle_condition: 1,
  extra_deliveries: 1,
  weather: "sunny",
  traffic: "low",
};

const label = (value: string) => (value[0].toUpperCase() + value.slice(1)).replace("Sandstorms", "Sandstorm");

interface SegmentsProps<T extends string | number> {
  legend: string;
  name: string;
  value: T;
  options: readonly T[];
  onChange: (value: T) => void;
}

function Segments<T extends string | number>({ legend, name, value, options, onChange }: SegmentsProps<T>) {
  return (
    <fieldset className="order-type-group">
      <legend>{legend}</legend>
      <div className="segmented" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
        {options.map((option) => (
          <label key={option} className="segment">
            <input type="radio" name={name} checked={value === option} onChange={() => onChange(option)} />
            <span>{typeof option === "string" ? label(option) : option}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

interface RiderControlsProps {
  rider: AssignedRider;
  onChange: (rider: AssignedRider) => void;
}

/** The assigned rider and the conditions on the trip. Every change updates the estimate. */
export function RiderControls({ rider, onChange }: RiderControlsProps) {
  const id = useId();
  const update = (change: Partial<AssignedRider>) => onChange({ ...rider, ...change });

  return (
    <section className="config-card" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="config-card-title">
        <Bike size={17} aria-hidden /> Assigned rider
      </h2>

      <div className="config-grid">
        <div className="field">
          <label htmlFor={`${id}-rating`} className="field-label">
            Rider rating
          </label>
          <Select
            id={`${id}-rating`}
            value={rider.rating}
            options={RATINGS.map((value) => ({ value, label: value.toFixed(1) }))}
            onChange={(rating) => update({ rating })}
          />
        </div>
        <div className="field">
          <label htmlFor={`${id}-weather`} className="field-label">
            Weather
          </label>
          <Select
            id={`${id}-weather`}
            value={rider.weather}
            options={WEATHER_OPTIONS.map((value) => ({ value, label: label(value) }))}
            onChange={(weather) => update({ weather })}
          />
        </div>
      </div>

      <Segments
        legend="Traffic"
        name={`${id}-traffic`}
        value={rider.traffic}
        options={TRAFFIC_OPTIONS}
        onChange={(traffic) => update({ traffic })}
      />

      <div className="config-grid">
        <Segments
          legend="Other orders on trip"
          name={`${id}-deliveries`}
          value={rider.extra_deliveries}
          options={EXTRA_DELIVERIES}
          onChange={(extra_deliveries) => update({ extra_deliveries })}
        />
        <Segments
          legend="Vehicle (0 = worst)"
          name={`${id}-vehicle`}
          value={rider.vehicle_condition}
          options={VEHICLE_CONDITIONS}
          onChange={(vehicle_condition) => update({ vehicle_condition })}
        />
      </div>
    </section>
  );
}
