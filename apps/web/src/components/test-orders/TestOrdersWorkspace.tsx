"use client";

import { Check, Loader2, Play, Shuffle, TriangleAlert } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Notice } from "@/components/ui/Notice";
import { useRowMotion } from "@/hooks/use-row-motion";
import { getErrorMessage, isAbortError } from "@/services/api/api-client";
import {
  checkTestOrder,
  getTestOrders,
  type CheckedPrediction,
  type TestOrder,
  type TestOrderCheck,
  type TestOrderList,
} from "@/services/api/test-orders.service";

const ORDERS_SHOWN = 10;
// A pause between orders when checking them all, so the table can be watched.
const STEP_PAUSE_MS = 350;

type ListState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; list: TestOrderList };

const title = (value: string | number) => {
  const text = String(value);
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/** Dataset times have no offset; show them as written. */
function orderTime(placedAt: string | null) {
  if (!placedAt) return null;
  const date = new Date(`${placedAt}Z`);
  if (Number.isNaN(date.getTime())) return null;
  const day = date.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  const time = date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "UTC" });
  return { day, time };
}

function inputChips(order: TestOrder): string[] {
  const value = order.inputs;
  const others = Number(value.multiple_deliveries);
  return [
    `${Number(value.road_distance_km).toFixed(1)} km`,
    String(value.City),
    value.Festival === "yes" ? "Festival" : "No festival",
    `Rider ${Number(value.Delivery_person_Ratings).toFixed(1)}`,
    `Vehicle ${value.Vehicle_condition}`,
    `${others} other order${others === 1 ? "" : "s"}`,
    title(value.Weather_conditions),
    `${title(value.Road_traffic_density)} traffic`,
  ];
}

function offBy(error: number | null) {
  if (error === null) return "—";
  if (Math.abs(error) < 0.05) return "Spot on";
  return `${error > 0 ? "+" : "−"}${Math.abs(error).toFixed(1)} ${error > 0 ? "late" : "early"}`;
}

const distance = (prediction: CheckedPrediction) =>
  prediction.error_minutes === null ? Number.POSITIVE_INFINITY : Math.abs(prediction.error_minutes);

/** Closest to the real time first; ties go to the better model overall. */
function rankByError(predictions: CheckedPrediction[]) {
  return [...predictions].sort(
    (a, b) => distance(a) - distance(b) || (a.test_mae ?? Infinity) - (b.test_mae ?? Infinity),
  );
}

interface TallyRow {
  model_id: string;
  model_name: string;
  mae: number;
  closest: number;
  test_mae: number | null;
}

/** Each model's average miss over every order checked so far. */
function tally(checks: TestOrderCheck[]): TallyRow[] {
  const rows = new Map<string, TallyRow & { total: number; count: number }>();
  for (const check of checks) {
    const winner = rankByError(check.predictions)[0]?.model_id;
    for (const prediction of check.predictions) {
      if (prediction.error_minutes === null) continue;
      const row = rows.get(prediction.model_id) ?? {
        model_id: prediction.model_id,
        model_name: prediction.model_name,
        mae: 0,
        closest: 0,
        test_mae: prediction.test_mae,
        total: 0,
        count: 0,
      };
      row.total += Math.abs(prediction.error_minutes);
      row.count += 1;
      row.mae = row.total / row.count;
      if (prediction.model_id === winner) row.closest += 1;
      rows.set(prediction.model_id, row);
    }
  }
  return [...rows.values()].sort((a, b) => a.mae - b.mae || (a.test_mae ?? 0) - (b.test_mae ?? 0));
}

export function TestOrdersWorkspace() {
  const [seed, setSeed] = useState(1);
  const [listState, setListState] = useState<ListState>({ status: "loading" });
  const [selected, setSelected] = useState<number | null>(null);
  const [checks, setChecks] = useState<Map<number, TestOrderCheck>>(new Map());
  const [checking, setChecking] = useState<number | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [runningAll, setRunningAll] = useState(false);
  const checksRef = useRef(checks);
  checksRef.current = checks;
  const stopAll = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    setListState({ status: "loading" });
    getTestOrders(seed, ORDERS_SHOWN, controller.signal)
      .then((list) => setListState({ status: "ready", list }))
      .catch((error: unknown) => {
        if (!isAbortError(error)) setListState({ status: "error", message: getErrorMessage(error) });
      });
    return () => controller.abort();
  }, [seed]);

  const check = useCallback(async (index: number) => {
    setSelected(index);
    setCheckError(null);
    if (checksRef.current.has(index)) return true;
    setChecking(index);
    try {
      const result = await checkTestOrder(index);
      setChecks((current) => new Map(current).set(index, result));
      return true;
    } catch (error) {
      setCheckError(getErrorMessage(error));
      return false;
    } finally {
      setChecking(null);
    }
  }, []);

  // Open the first order of each new pick.
  const orders = useMemo(() => (listState.status === "ready" ? listState.list.orders : []), [listState]);
  useEffect(() => {
    if (orders.length > 0) void check(orders[0].index);
  }, [orders, check]);

  const checkAll = async () => {
    stopAll.current = false;
    setRunningAll(true);
    for (const order of orders) {
      if (stopAll.current) break;
      if (checksRef.current.has(order.index)) continue;
      if (!(await check(order.index))) break;
      await new Promise((resolve) => setTimeout(resolve, STEP_PAUSE_MS));
    }
    setRunningAll(false);
  };

  const newPick = () => {
    stopAll.current = true;
    setSelected(null);
    setSeed(Math.floor(Math.random() * 1_000_000) + 2);
  };

  const current = selected !== null ? checks.get(selected) ?? null : null;
  const currentOrder = orders.find((order) => order.index === selected) ?? current?.order ?? null;
  const ranked = current ? rankByError(current.predictions) : [];
  const closest = ranked[0] ?? null;
  const rowRef = useRowMotion(ranked.map((prediction) => prediction.model_id));
  const scores = tally([...checks.values()]);
  const tallyRef = useRowMotion(scores.map((row) => row.model_id));
  const uncheckedShown = orders.filter((order) => !checks.has(order.index)).length;
  const when = orderTime(currentOrder?.placed_at ?? null);

  return (
    <div className="container page predict-page test-orders-page">
      <header className="test-orders-header">
        <h1 className="page-heading">Test orders</h1>
        <p className="page-intro">
          Real orders from the dataset that no model was trained or tuned on. Pick one: every model predicts it now,
          and you see how close each got to the real delivery time.
        </p>
      </header>

      <div className="predict-layout">
        <section className="config-card test-order-picker" aria-labelledby="test-orders-list">
          <div className="test-order-picker-head">
            <h2 id="test-orders-list" className="config-card-title">
              Unseen orders
            </h2>
            {listState.status === "ready" && (
              <span className="test-order-count">
                {ORDERS_SHOWN} of {listState.list.complete_orders.toLocaleString("en-US")}
              </span>
            )}
          </div>

          {listState.status === "error" ? (
            <Notice
              tone="error"
              action={
                <button type="button" className="button button-secondary" onClick={() => setSeed((s) => s + 1)}>
                  Try again
                </button>
              }
            >
              {listState.message}
            </Notice>
          ) : listState.status === "loading" ? (
            <p className="test-order-loading">
              <Loader2 className="spin" size={16} aria-hidden /> Picking orders
            </p>
          ) : (
            <ul className="test-order-list">
              {orders.map((order) => {
                const time = orderTime(order.placed_at);
                const done = checks.get(order.index);
                const win = done ? rankByError(done.predictions)[0] : null;
                return (
                  <li key={order.index}>
                    <button
                      type="button"
                      className="test-order-item"
                      aria-pressed={order.index === selected}
                      onClick={() => void check(order.index)}
                    >
                      <span className="test-order-main">
                        <span className="test-order-when">
                          {time ? `${time.day} · ${time.time}` : `Order ${order.index}`}
                        </span>
                        <span className="test-order-meta">
                          {Number(order.inputs.road_distance_km).toFixed(1)} km · {order.inputs.City} ·{" "}
                          {title(order.inputs.Road_traffic_density)}
                        </span>
                      </span>
                      <span className="test-order-real">
                        {order.actual_minutes} min
                        {checking === order.index ? (
                          <Loader2 className="spin" size={13} aria-label="Predicting" />
                        ) : win ? (
                          <Check size={13} aria-label="Checked" />
                        ) : null}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="test-order-actions">
            <button
              type="button"
              className="button button-primary"
              onClick={() => void checkAll()}
              disabled={runningAll || uncheckedShown === 0 || listState.status !== "ready"}
            >
              {runningAll ? <Loader2 className="spin" size={16} aria-hidden /> : <Play size={16} aria-hidden />}
              {runningAll ? "Checking" : `Check all ${ORDERS_SHOWN}`}
            </button>
            <button type="button" className="button button-secondary" onClick={newPick}>
              <Shuffle size={16} aria-hidden /> New orders
            </button>
          </div>
        </section>

        <div className="test-orders-output">
          <section className="result" aria-labelledby="test-order-result" aria-busy={checking !== null}>
            {current && currentOrder ? (
              <>
                <div className="result-headline">
                  <p className="result-stage">
                    Unseen order
                    {checking !== null && <Loader2 className="spin" size={14} aria-label="Updating" />}
                  </p>
                  <h2 id="test-order-result" className="result-heading">
                    Real delivery time
                  </h2>
                  <p className="result-time" key={currentOrder.index}>
                    {current.order.actual_minutes}
                    <span>minutes</span>
                  </p>
                  {when && (
                    <p className="result-arrival">
                      Ordered {when.day}, {when.time}
                    </p>
                  )}
                  {closest?.predicted_minutes != null && (
                    <p className="result-change">
                      Closest: {closest.model_name}, {closest.predicted_minutes.toFixed(1)} min (
                      {offBy(closest.error_minutes).toLowerCase()})
                    </p>
                  )}
                  <ul className="test-order-chips" aria-label="Model inputs">
                    {inputChips(current.order).map((chip) => (
                      <li key={chip}>{chip}</li>
                    ))}
                  </ul>
                </div>

                <div className="result-details">
                  <table className="result-table">
                    <caption>Ranked by how close they got</caption>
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
                          Off by
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {ranked.map((prediction, index) => (
                        <tr
                          key={prediction.model_id}
                          ref={rowRef(prediction.model_id)}
                          aria-current={prediction === closest ? "true" : undefined}
                        >
                          <td className="result-rank">{index + 1}</td>
                          <th scope="row">
                            {prediction.model_name}
                            {prediction === closest && <span className="result-table-tag">Closest</span>}
                          </th>
                          <td className="is-numeric">
                            {prediction.predicted_minutes === null
                              ? "Unavailable"
                              : `${prediction.predicted_minutes.toFixed(1)} min`}
                          </td>
                          <td className="is-numeric">{offBy(prediction.error_minutes)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="compare-note">
                    Predicted just now by the saved models. Late means the model said longer than it really took.
                  </p>
                </div>
              </>
            ) : (
              <div className="result-empty">
                {checkError ? (
                  <p className="result-warning">
                    <TriangleAlert size={16} aria-hidden />
                    <span>{checkError}</span>
                  </p>
                ) : (
                  <p className="result-loading">
                    <Loader2 className="spin" size={18} aria-hidden /> Running every model
                  </p>
                )}
              </div>
            )}
          </section>

          {checkError && current && (
            <Notice tone="error">{checkError}</Notice>
          )}

          <section className="config-card" aria-labelledby="test-orders-tally">
            <div className="test-order-picker-head">
              <h2 id="test-orders-tally" className="config-card-title">
                Your checks: {checks.size} order{checks.size === 1 ? "" : "s"}
              </h2>
              {checks.size > 0 && (
                <button type="button" className="text-link test-order-reset" onClick={() => setChecks(new Map())}>
                  Reset
                </button>
              )}
            </div>
            {scores.length === 0 ? (
              <p className="field-hint">Each order you check adds to this tally.</p>
            ) : (
              <table className="data-table tally-table">
                <thead>
                  <tr>
                    <th scope="col">Model</th>
                    <th scope="col" className="is-numeric">
                      Avg miss here
                    </th>
                    <th scope="col" className="is-numeric">
                      Closest
                    </th>
                    <th scope="col" className="is-numeric">
                      Avg miss, all test orders
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {scores.map((row, index) => (
                    <tr
                      key={row.model_id}
                      ref={tallyRef(row.model_id)}
                      className={index === 0 ? "is-highlighted" : undefined}
                    >
                      <th scope="row">{row.model_name}</th>
                      <td className="is-numeric">{row.mae.toFixed(2)} min</td>
                      <td className="is-numeric">{row.closest}×</td>
                      <td className="is-numeric">{row.test_mae === null ? "—" : `${row.test_mae.toFixed(2)} min`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
