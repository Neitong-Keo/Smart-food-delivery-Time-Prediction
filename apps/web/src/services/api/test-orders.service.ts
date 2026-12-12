import { apiRequest } from "@/services/api/api-client";

export type TestOrderInputs = Record<string, string | number>;

/** Mirrors `HeldOutOrderSchema` in apps/backend/app/schemas/held_out.py. */
export interface TestOrder {
  index: number;
  /** Local order time from the dataset, without an offset. */
  placed_at: string | null;
  inputs: TestOrderInputs;
  actual_minutes: number;
}

export interface TestOrderList {
  seed: number;
  test_orders: number;
  complete_orders: number;
  orders: TestOrder[];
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
    placed_at: typeof value.placed_at === "string" ? value.placed_at : null,
    inputs: value.inputs as TestOrderInputs,
    actual_minutes: value.actual_minutes,
  };
}

function parseList(value: unknown): TestOrderList {
  if (!isRecord(value) || !Array.isArray(value.orders) || typeof value.complete_orders !== "number") {
    throw new Error("Invalid test order list.");
  }
  return {
    seed: Number(value.seed),
    test_orders: Number(value.test_orders),
    complete_orders: value.complete_orders,
    orders: value.orders.map(parseOrder),
  };
}

function parseCheck(value: unknown): TestOrderCheck {
  if (!isRecord(value) || !Array.isArray(value.predictions)) throw new Error("Invalid check.");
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
    predictions,
  };
}

/** A repeatable random pick of rider-assigned test orders. */
export function getTestOrders(seed: number, count: number, signal?: AbortSignal): Promise<TestOrderList> {
  return apiRequest(`/api/test-orders?stage=assigned&count=${count}&seed=${seed}`, { signal, parse: parseList });
}

/** Every rider-assigned model's live prediction for one test order. */
export function checkTestOrder(index: number, signal?: AbortSignal): Promise<TestOrderCheck> {
  return apiRequest(`/api/test-orders/${index}/predictions?stage=assigned`, { signal, parse: parseCheck });
}
