import type { Metadata } from "next";

import { DishPicker } from "@/components/restaurants/DishPicker";

export const metadata: Metadata = { title: "Choose a Dish" };

export default async function RestaurantMenuPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DishPicker restaurantId={id} />;
}
