"use client";

import { ArrowLeft, Check } from "lucide-react";
import Link from "next/link";

import { RouteSteps } from "@/components/flow/RouteSteps";
import { WorkspaceSkeleton } from "@/components/flow/WorkspaceSkeleton";
import { RestaurantImage } from "@/components/restaurants/RestaurantImage";
import { Notice } from "@/components/ui/Notice";
import { useDeliveryDraft } from "@/hooks/use-delivery-draft";
import { useRestaurant } from "@/hooks/use-restaurants";
import { DISH_KINDS } from "@/types/restaurant";

/** One restaurant's menu. An order is a single dish. */
export function DishPicker({ restaurantId }: { restaurantId: string }) {
  const { draft, isHydrated, selectDish } = useDeliveryDraft();
  const { restaurant, status, error, retry } = useRestaurant(restaurantId);

  if (!isHydrated || status === "loading") {
    return (
      <div className="container page">
        <RouteSteps current="dish" />
        <WorkspaceSkeleton />
      </div>
    );
  }

  if (!restaurant) {
    return (
      <div className="container page">
        <RouteSteps current="dish" />
        <Notice
          tone="error"
          title="This restaurant couldn't be loaded"
          action={
            <button type="button" className="button button-secondary" onClick={retry}>
              Try again
            </button>
          }
        >
          {error}
        </Notice>
      </div>
    );
  }

  const selectedId = draft.restaurantId === restaurant.id ? draft.dishId : null;
  const selected = restaurant.menu.find((dish) => dish.id === selectedId);

  return (
    <div className="container page">
      <RouteSteps current="dish" />

      <Link href="/restaurants" className="text-link menu-back">
        <ArrowLeft size={15} aria-hidden /> All restaurants
      </Link>
      <h1 className="page-heading">{restaurant.name}</h1>
      <p className="page-intro">
        {restaurant.cuisine ? `${restaurant.cuisine} · ` : ""}
        {restaurant.address}
      </p>

      <fieldset className="dish-options">
        <legend>Choose a snack, a meal or a drink</legend>
        <div className="dish-grid">
          {restaurant.menu.map((dish) => (
            <label key={dish.id} className="dish-card">
              <input
                type="radio"
                name="dish"
                value={dish.id}
                checked={dish.id === selectedId}
                onChange={() => selectDish(restaurant.id, dish.id)}
              />
              <span className="restaurant-photo">
                <RestaurantImage src={dish.image_url} alt="" eager />
                {dish.id === selectedId && (
                  <span className="restaurant-check" aria-hidden="true">
                    <Check size={16} strokeWidth={3} />
                  </span>
                )}
              </span>
              <span className="dish-kind">{DISH_KINDS[dish.kind]}</span>
              <span className="dish-name">{dish.name}</span>
              <span className="dish-description">{dish.description}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {selected ? (
        <Link href="/predict" className="button button-primary button-lg">
          Predict delivery time
        </Link>
      ) : (
        <button type="button" className="button button-primary button-lg" disabled>
          Choose a dish to continue
        </button>
      )}
    </div>
  );
}
