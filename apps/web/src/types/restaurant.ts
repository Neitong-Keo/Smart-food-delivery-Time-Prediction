/** Order types from the dataset (`Type_of_order`), as the menu shows them. */
export const DISH_KINDS = { snack: "Snack", meal: "Meal", drinks: "Drink", buffet: "Buffet" } as const;
export type DishKind = keyof typeof DISH_KINDS;

export interface Dish {
  id: string;
  kind: DishKind;
  name: string;
  description: string;
  image_url: string | null;
}

export interface Restaurant {
  id: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  cuisine: string | null;
  rating: number | null;
  image_url: string | null;
  city_type: string;
  time_zone?: string | null;
  menu: Dish[];
}

export interface RestaurantListResponse {
  items: Restaurant[];
  total: number;
  cuisines: string[];
  data_source: "sample" | "database";
}

export interface RestaurantFilters {
  search?: string;
  cuisine?: string;
}
