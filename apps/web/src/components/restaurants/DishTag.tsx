import { Cookie, CupSoda, Utensils, UtensilsCrossed } from "lucide-react";

import { DISH_KINDS, type DishKind } from "@/types/restaurant";

const ICONS = { snack: Cookie, meal: Utensils, drinks: CupSoda, buffet: UtensilsCrossed } as const;

/** Shows whether a dish is a snack, a meal or a drink. */
export function DishTag({ kind }: { kind: DishKind }) {
  const Icon = ICONS[kind];
  return (
    <span className="dish-tag" data-kind={kind}>
      <Icon size={13} aria-hidden />
      {DISH_KINDS[kind]}
    </span>
  );
}
