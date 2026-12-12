import { toLocalIsoString } from "@/lib/format";
import type { DeliveryLocation, RouteSummary } from "@/types/location";
import type { PredictionRequest } from "@/types/prediction";
import type { Restaurant } from "@/types/restaurant";

export interface PredictionInput {
  restaurant: Restaurant;
  location: DeliveryLocation;
  route: RouteSummary;
  isFestival: boolean;
  /** Restaurant-local ISO time with its offset, from the order time picker. Null means now. */
  orderPlacedAt?: string | null;
}

/**
 * Build the API request. `placedAt` overrides the input's order time: pass a Date for an
 * instant (sent with the browser's offset) or an ISO string that already has an offset.
 */
export function buildPredictionRequest(
  { restaurant, location, route, isFestival, orderPlacedAt }: PredictionInput,
  placedAt: Date | string = orderPlacedAt ?? new Date(),
): PredictionRequest {
  return {
    restaurant_id: restaurant.id,
    restaurant_latitude: restaurant.latitude,
    restaurant_longitude: restaurant.longitude,
    delivery_latitude: location.lat,
    delivery_longitude: location.lng,
    road_distance_km: route.distanceKm,
    route_duration_minutes: route.durationMinutes,
    is_festival: isFestival,
    order_placed_at: typeof placedAt === "string" ? placedAt : toLocalIsoString(placedAt),
  };
}
