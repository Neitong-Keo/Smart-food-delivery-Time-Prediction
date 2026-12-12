"use client";

import { useLayoutEffect, useRef } from "react";

/**
 * Slide a table row from its old place to its new one when its rank changes.
 * Pass the row ids in their current order; attach the returned ref to each row.
 */
export function useRowMotion(order: string[]) {
  const rows = useRef(new Map<string, HTMLTableRowElement>());
  const last = useRef(new Map<string, { top: number; rank: number }>());

  useLayoutEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    rows.current.forEach((row, id) => {
      const now = { top: row.offsetTop, rank: order.indexOf(id) };
      const before = last.current.get(id);
      last.current.set(id, now);
      if (!before || reduce || before.rank === now.rank) return;
      row.animate([{ transform: `translateY(${before.top - now.top}px)` }, { transform: "translateY(0)" }], {
        duration: 480,
        easing: "cubic-bezier(0.22, 0.8, 0.28, 1)",
      });
    });
  });

  return (id: string) => (row: HTMLTableRowElement | null) => {
    if (row) rows.current.set(id, row);
    else rows.current.delete(id);
  };
}
