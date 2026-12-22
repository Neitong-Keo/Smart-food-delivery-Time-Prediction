"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { DEFAULT_DELIVERY } from "@/lib/demo-locations";
import { isValidLatLng } from "@/lib/geo";
import { isZonedIsoString } from "@/lib/order-time";
import type { DeliveryLocation, RouteSummary } from "@/types/location";

export interface DeliveryDraft {
  restaurantId: string | null;
  dishId: string | null;
  location: DeliveryLocation;
  route: RouteSummary | null;
  isFestival: boolean;
  /** Chosen order time in the restaurant's local time, with its UTC offset. Null means "now". */
  orderPlacedAt: string | null;
}

interface DeliveryDraftContextValue {
  draft: DeliveryDraft;
  isHydrated: boolean;
  /** Choosing a dish also chooses its restaurant. */
  selectDish: (restaurantId: string, dishId: string) => void;
  setLocation: (location: DeliveryLocation) => void;
  setRoute: (route: RouteSummary | null) => void;
  setOrderDetails: (
    details: Partial<Pick<DeliveryDraft, "isFestival" | "orderPlacedAt">>,
  ) => void;
  resetDraft: () => void;
}

const STORAGE_KEY = "smart-delivery-draft-v5";
const EMPTY_DRAFT: DeliveryDraft = {
  restaurantId: null,
  dishId: null,
  location: DEFAULT_DELIVERY,
  route: null,
  isFestival: false,
  orderPlacedAt: null,
};

const DeliveryDraftContext = createContext<DeliveryDraftContextValue | null>(null);

function readStoredDraft(): DeliveryDraft {
  try {
    const stored = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) ?? "null") as
      | Partial<DeliveryDraft>
      | null;
    if (!stored) return EMPTY_DRAFT;
    const location = stored.location && isValidLatLng(stored.location) ? stored.location : DEFAULT_DELIVERY;
    return {
      restaurantId: typeof stored.restaurantId === "string" ? stored.restaurantId : null,
      dishId: typeof stored.dishId === "string" ? stored.dishId : null,
      location,
      route: stored.route?.key ? stored.route : null,
      isFestival: stored.isFestival === true,
      orderPlacedAt:
        typeof stored.orderPlacedAt === "string" && isZonedIsoString(stored.orderPlacedAt)
          ? stored.orderPlacedAt
          : null,
    };
  } catch {
    return EMPTY_DRAFT;
  }
}

export function DeliveryDraftProvider({ children }: { children: ReactNode }) {
  const [draft, setDraft] = useState<DeliveryDraft>(EMPTY_DRAFT);
  const [isHydrated, setIsHydrated] = useState(false);

  useEffect(() => {
    setDraft(readStoredDraft());
    setIsHydrated(true);
  }, []);

  useEffect(() => {
    if (!isHydrated) return;
    try {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
    } catch {
      // The draft still works for this page view if storage is unavailable.
    }
  }, [draft, isHydrated]);

  const selectDish = useCallback((restaurantId: string, dishId: string) => {
    setDraft((current) => ({
      ...current,
      restaurantId,
      dishId,
      route: current.restaurantId === restaurantId ? current.route : null,
    }));
  }, []);

  const setLocation = useCallback((location: DeliveryLocation) => {
    setDraft((current) => {
      const moved = current.location.lat !== location.lat || current.location.lng !== location.lng;
      return { ...current, location, route: moved ? null : current.route };
    });
  }, []);

  const setRoute = useCallback((route: RouteSummary | null) => {
    setDraft((current) => ({ ...current, route }));
  }, []);

  const setOrderDetails = useCallback<DeliveryDraftContextValue["setOrderDetails"]>((details) => {
    setDraft((current) => ({ ...current, ...details }));
  }, []);

  const resetDraft = useCallback(() => setDraft(EMPTY_DRAFT), []);

  const value = useMemo(
    () => ({ draft, isHydrated, selectDish, setLocation, setRoute, setOrderDetails, resetDraft }),
    [draft, isHydrated, selectDish, setLocation, setRoute, setOrderDetails, resetDraft],
  );

  return <DeliveryDraftContext.Provider value={value}>{children}</DeliveryDraftContext.Provider>;
}

export function useDeliveryDraft(): DeliveryDraftContextValue {
  const context = useContext(DeliveryDraftContext);
  if (!context) throw new Error("useDeliveryDraft must be used inside DeliveryDraftProvider.");
  return context;
}
