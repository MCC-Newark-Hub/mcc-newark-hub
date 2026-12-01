import { useEffect, useState } from "react";

// The three screen tiers (FRONTEND_SYSTEM_GUIDELINES.md § 6.1). index.css uses the same numbers:
// phone is max-width:767px, tablet 768–1199px, desktop from 1200px.
export const TABLET_MIN = 768;
export const DESKTOP_MIN = 1200;

export function breakpointFor(width) {
  if (width < TABLET_MIN) return "phone";
  if (width < DESKTOP_MIN) return "tablet";
  return "desktop";
}

const QUERIES = [`(min-width: ${TABLET_MIN}px)`, `(min-width: ${DESKTOP_MIN}px)`];

function read() {
  if (typeof window === "undefined") return "desktop";
  if (!window.matchMedia) return breakpointFor(window.innerWidth || DESKTOP_MIN);
  const [tablet, desktop] = QUERIES.map((q) => window.matchMedia(q).matches);
  return desktop ? "desktop" : tablet ? "tablet" : "phone";
}

// "phone" | "tablet" | "desktop", updated when the window crosses a tier.
export function useBreakpoint() {
  const [bp, setBp] = useState(read);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return undefined;
    const lists = QUERIES.map((q) => window.matchMedia(q));
    const onChange = () => setBp(read());
    lists.forEach((mq) => mq.addEventListener("change", onChange));
    return () => lists.forEach((mq) => mq.removeEventListener("change", onChange));
  }, []);
  return bp;
}
