"use client";

import { useEffect, useId, useState } from "react";

import { Select } from "@/components/ui/Select";

import {
  TRAINING_HOURS_LABEL,
  WEEKDAYS,
  buildZonedIso,
  currentOrderTime,
  formatOrderTimeOfDay,
  parseZonedIso,
  zoneOffset,
  type OrderTime,
} from "@/lib/order-time";

interface OrderTimePickerProps {
  /** Restaurant-local ISO time, or null for "now". */
  value: string | null;
  timeZone?: string | null;
  onChange: (value: string | null) => void;
}

/** Half-hour slots, plus the current value when it falls between them (from "Now"). */
const SLOTS = Array.from({ length: 48 }, (_, index) => {
  const hours = String(Math.floor(index / 2)).padStart(2, "0");
  return `${hours}:${index % 2 ? "30" : "00"}`;
});

function timeOptions(current: string) {
  const values = SLOTS.includes(current) ? SLOTS : [...SLOTS, current].sort();
  return values.map((value) => ({ value, label: formatOrderTimeOfDay(value) }));
}

/** Choose when the order is placed. The model uses the hour. */
export function OrderTimePicker({ value, timeZone, onChange }: OrderTimePickerProps) {
  const id = useId();
  const chosen = parseZonedIso(value);
  const [now, setNow] = useState<OrderTime | null>(null);

  // Read the clock after hydration so the server and browser render the same markup.
  useEffect(() => {
    const update = () => setNow(currentOrderTime(timeZone));
    update();
    const timer = window.setInterval(update, 30_000);
    return () => window.clearInterval(timer);
  }, [timeZone]);

  const shown = chosen ?? now;
  const offset = zoneOffset(new Date(), timeZone);
  const setTime = (next: OrderTime) => onChange(buildZonedIso(next, timeZone));

  return (
    <fieldset className="order-type-group order-time">
      <legend>Order time</legend>
      <div className="segmented segmented-2">
        <label className="segment">
          <input type="radio" name={`${id}-mode`} checked={!chosen} onChange={() => onChange(null)} />
          <span>Now</span>
        </label>
        <label className="segment">
          <input
            type="radio"
            name={`${id}-mode`}
            checked={Boolean(chosen)}
            onChange={() => setTime(now ?? currentOrderTime(timeZone))}
          />
          <span>Choose a time</span>
        </label>
      </div>

      {chosen ? (
        <div className="order-time-fields">
          <div className="field">
            <label htmlFor={`${id}-day`} className="field-label">
              Day
            </label>
            <Select
              id={`${id}-day`}
              value={chosen.dayOfWeek}
              options={WEEKDAYS.map((day, index) => ({ value: index, label: day }))}
              onChange={(dayOfWeek) => setTime({ ...chosen, dayOfWeek })}
            />
          </div>
          <div className="field">
            <label htmlFor={`${id}-time`} className="field-label">
              Time
            </label>
            <Select
              id={`${id}-time`}
              value={chosen.time}
              options={timeOptions(chosen.time)}
              onChange={(time) => setTime({ ...chosen, time })}
            />
          </div>
        </div>
      ) : (
        <p className="order-time-now" aria-live="polite">
          {shown ? `${WEEKDAYS[shown.dayOfWeek]}, ${formatOrderTimeOfDay(shown.time)}` : " "}
        </p>
      )}

      <p className="field-hint">
        Restaurant time (UTC{offset}). Trained on {TRAINING_HOURS_LABEL}.
      </p>
    </fieldset>
  );
}
