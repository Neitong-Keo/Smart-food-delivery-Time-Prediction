import type { ModelPrediction } from "@/types/prediction";

/** A model's error for this order: on similar test orders when measured, otherwise on all of them. */
export function accuracyOf(prediction: ModelPrediction): number | null {
  return prediction.similar_mae ?? prediction.test_mae;
}

/**
 * Order models from most to least accurate for this order: lowest error on similar test
 * orders first. Models that couldn't predict, or have no score, go last.
 */
export function rankPredictions(predictions: ModelPrediction[]): ModelPrediction[] {
  const score = (prediction: ModelPrediction) =>
    prediction.predicted_delivery_time_minutes === null ? Infinity : (accuracyOf(prediction) ?? Number.MAX_VALUE);
  return [...predictions].sort((a, b) => score(a) - score(b) || Number(b.selected) - Number(a.selected));
}
