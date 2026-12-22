"use client";

import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef } from "react";

/** How far along the app a screen is, so moving on slides one way and going back the other. */
function screenOrder(path: string): number {
  if (path === "/") return 0;
  if (path === "/restaurants") return 1;
  if (path.startsWith("/restaurants/")) return 2;
  if (path === "/predict") return 3;
  if (path === "/history") return 4;
  if (path === "/explore") return 5;
  if (path === "/test-orders") return 6;
  return 7;
}

const isTechnical = (path: string) => path.startsWith("/technical");

/** Slide and fade each screen in when the page changes. The first page load doesn't animate. */
export function ScreenTransition() {
  const pathname = usePathname();
  const previous = useRef(pathname);

  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = pathname;
    if (from === pathname || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    // The report's sidebar stays still while moving between its sections.
    const withinReport = isTechnical(from) && isTechnical(pathname);
    const screen = document.querySelector(withinReport ? ".tech-article" : "#main-content > *");
    const offset = withinReport ? 0 : screenOrder(pathname) >= screenOrder(from) ? 48 : -48;
    const animation = screen?.animate(
      [
        { opacity: 0, transform: `translate(${offset}px, ${withinReport ? 12 : 0}px)` },
        { opacity: 1, transform: "none" },
      ],
      { duration: 380, easing: "cubic-bezier(0.22, 0.8, 0.28, 1)" },
    );
    return () => animation?.cancel();
  }, [pathname]);

  return null;
}
