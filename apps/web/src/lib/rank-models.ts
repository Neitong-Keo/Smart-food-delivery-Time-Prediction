import type { ModelPrediction } from "@/types/prediction";

/**
 * Order models from most to least accurate: lowest test MAE first. Models that couldn't predict,
 * or have no recorded score, go last. The first entry is the one the demo headlines.
 */
export function rankPredictions(predictions: ModelPrediction[]): ModelPrediction[] {
  const score = (prediction: ModelPrediction) =>
    prediction.predicted_delivery_time_minutes === null ? Infinity : (prediction.test_mae ?? Number.MAX_VALUE);
  return [...predictions].sort((a, b) => score(a) - score(b) || Number(b.selected) - Number(a.selected));
}
