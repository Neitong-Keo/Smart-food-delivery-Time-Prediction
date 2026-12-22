import { apiRequest } from "@/services/api/api-client";

export type TestOrderInputs = Record<string, string | number | null>;

/** Mirrors `HeldOutOrderSchema` in apps/backend/app/schemas/held_out.py. */
export interface TestOrder {
  index: number;
  order_id: string | null;
  /** Local order time from the dataset, without an offset. */
  placed_at: string | null;
  inputs: TestOrderInputs;
  actual_minutes: number;
}

export interface TestOrderList {
  test_orders: number;
  /** Orders that match the search. */
  matched_orders: number;
  page: number;
  page_count: number;
  orders: TestOrder[];
}

/** One dataset column's value for an order. */
export interface OrderFeature {
  name: string;
  value: string | number | boolean | null;
  description: string | null;
  /** Whether every model receives this column. */
  model_input: boolean;
}

export interface CheckedPrediction {
  model_id: string;
  model_name: string;
  selected: boolean;
  predicted_minutes: number | null;
  /** Predicted minus real: positive means the model said later than it really took. */
  error_minutes: number | null;
  detail: string | null;
  /** Mean absolute error over the whole test set. */
  test_mae: number | null;
}

export interface TestOrderCheck {
  model_status: "demo" | "live";
  order: TestOrder;
  /** Every dataset column, model inputs first. */
  features: OrderFeature[];
  predictions: CheckedPrediction[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isNumberOrNull = (value: unknown) => value === null || value === undefined || typeof value === "number";

function parseOrder(value: unknown): TestOrder {
  if (
    !isRecord(value) ||
    typeof value.index !== "number" ||
    typeof value.actual_minutes !== "number" ||
    !isRecord(value.inputs)
  ) {
    throw new Error("Invalid test order.");
  }
  return {
    index: value.index,
    order_id: typeof value.order_id === "string" ? value.order_id : null,
    placed_at: typeof value.placed_at === "string" ? value.placed_at : null,
    inputs: value.inputs as TestOrderInputs,
    actual_minutes: value.actual_minutes,
  };
}

function parseList(value: unknown): TestOrderList {
  if (!isRecord(value) || !Array.isArray(value.orders) || typeof value.matched_orders !== "number") {
    throw new Error("Invalid test order list.");
  }
  return {
    test_orders: Number(value.test_orders),
    matched_orders: value.matched_orders,
    page: Number(value.page),
    page_count: Number(value.page_count),
    orders: value.orders.map(parseOrder),
  };
}

function parseCheck(value: unknown): TestOrderCheck {
  if (!isRecord(value) || !Array.isArray(value.predictions) || !Array.isArray(value.features)) throw new Error("Invalid check.");
  const predictions = value.predictions.map((item): CheckedPrediction => {
    if (
      !isRecord(item) ||
      typeof item.model_id !== "string" ||
      typeof item.model_name !== "string" ||
      !isNumberOrNull(item.predicted_minutes) ||
      !isNumberOrNull(item.error_minutes)
    ) {
      throw new Error("Invalid prediction.");
    }
    return {
      model_id: item.model_id,
      model_name: item.model_name,
      selected: item.selected === true,
      predicted_minutes: (item.predicted_minutes as number | null | undefined) ?? null,
      error_minutes: (item.error_minutes as number | null | undefined) ?? null,
      detail: typeof item.detail === "string" ? item.detail : null,
      test_mae: typeof item.test_mae === "number" ? item.test_mae : null,
    };
  });
  return {
    model_status: value.model_status === "live" ? "live" : "demo",
    order: parseOrder(value.order),
    features: value.features.filter(
      (item): item is OrderFeature => isRecord(item) && typeof item.name === "string",
    ),
    predictions,
  };
}

/** One page of every test order, oldest first. */
export function getTestOrders(page: number, search: string, signal?: AbortSignal): Promise<TestOrderList> {
  const params = new URLSearchParams({ page: String(page), page_size: "100" });
  if (search.trim()) params.set("search", search.trim());
  return apiRequest(`/api/test-orders?${params}`, { signal, parse: parseList });
}

/** Every model's live prediction for one test order. */
export function checkTestOrder(index: number, signal?: AbortSignal): Promise<TestOrderCheck> {
  return apiRequest(`/api/test-orders/${index}/predictions`, { signal, parse: parseCheck });
}
