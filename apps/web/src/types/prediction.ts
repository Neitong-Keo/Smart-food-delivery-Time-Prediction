export type ModelStatus = "demo" | "live";
export type ModelAvailability = ModelStatus | "unavailable";

/** Labels the dataset uses, in the order the app shows them. */
export const WEATHER_OPTIONS = ["sunny", "cloudy", "windy", "fog", "stormy", "sandstorms"] as const;
export const TRAFFIC_OPTIONS = ["low", "medium", "high", "jam"] as const;
export type Weather = (typeof WEATHER_OPTIONS)[number];
export type Traffic = (typeof TRAFFIC_OPTIONS)[number];

/** Mirrors `AssignedRider`: what becomes known once a rider accepts the order. */
export interface AssignedRider {
  /** The rider's average rating, 1 to 5. */
  rating: number;
  /** Vehicle condition score from the dataset, 0 to 3. */
  vehicle_condition: number;
  /** Other orders the rider carries on the same trip, 0 to 3. */
  extra_deliveries: number;
  weather: Weather;
  traffic: Traffic;
}

/** Mirrors `PredictionRequest` in apps/backend/app/schemas/prediction.py. */
export interface PredictionRequest {
  restaurant_id: string;
  restaurant_latitude: number;
  restaurant_longitude: number;
  delivery_latitude: number;
  delivery_longitude: number;
  /** Actual distance along the road from the routing service. */
  road_distance_km: number;
  /** Drive time from the routing service, without live traffic. */
  route_duration_minutes: number;
  is_festival: boolean;
  order_placed_at: string;
  /** Model to predict with. The API uses its selected model when this is left out. */
  model_id?: string;
  /** Required to predict: every model uses the assigned rider. The preview works without it. */
  rider?: AssignedRider;
}

export interface PredictionIssue {
  code: string;
  severity: "warning" | "blocked";
  message: string;
}

/** Mirrors `PredictionResponse` in apps/backend/app/schemas/prediction.py. */
export interface PredictionResponse {
  predicted_delivery_time_minutes: number;
  model_status: ModelStatus;
  model_id?: string;
  model_name?: string;
  warnings: PredictionIssue[];
}

/** Errors in minutes on one evaluation partition. */
export interface ModelScores {
  mae: number;
  rmse: number;
  r2: number;
  mean_signed_error_minutes: number | null;
}

/** Mirrors `ModelSummary` in apps/backend/app/schemas/prediction.py. */
export interface ModelSummary {
  id: string;
  name: string;
  selected: boolean;
  status: ModelAvailability;
  detail: string | null;
  validation: ModelScores | null;
  test: ModelScores | null;
}

export interface ModelList {
  selected_model_id: string;
  models: ModelSummary[];
}

/** One model's prediction for an order, or why it has none. */
export interface ModelPrediction {
  model_id: string;
  model_name: string;
  selected: boolean;
  predicted_delivery_time_minutes: number | null;
  detail: string | null;
  test_mae: number | null;
  /** Mean absolute error on the test orders most like this one. Null when the API can't measure it. */
  similar_mae?: number | null;
}

/** Mirrors `PredictionComparisonResponse`: every model's prediction for the same order. */
export interface PredictionComparison {
  model_status: ModelStatus;
  selected_model_id: string;
  predictions: ModelPrediction[];
  warnings: PredictionIssue[];
  /** How many test orders `similar_mae` is measured on. */
  similar_orders?: number | null;
}

/** The exact inputs the backend would give the model for an order. */
export interface PredictionPreview {
  can_predict: boolean;
  model_input: Record<string, string | number | null>;
  issues: PredictionIssue[];
}

export interface ServingLimits {
  training_road_distance_min_km: number;
  training_road_distance_max_km: number;
  blocked_road_distance_min_km: number;
  blocked_road_distance_max_km: number;
  supported_order_hours: number[];
}

export interface ModelInfo {
  model_status: ModelAvailability;
  detail: string | null;
  feature_columns: string[];
  limits: ServingLimits;
  metrics: Record<string, string | number> | null;
}

export interface PredictionHistoryEntry {
  id: string;
  createdAt: string;
  restaurantId: string;
  restaurantName: string;
  restaurantImageUrl: string | null;
  destination: string;
  distanceKm: number;
  /** Only present on entries saved before predictions required a road route. */
  distanceSource?: "road" | "straight_line";
  mapsDurationMinutes: number | null;
  predictedMinutes: number;
  modelStatus: ModelStatus;
  /** The best-ranked model, whose prediction was saved. */
  modelName?: string;
  outsideTrainingRange?: boolean;
}

export type NewPredictionHistoryEntry = Omit<PredictionHistoryEntry, "id" | "createdAt">;
