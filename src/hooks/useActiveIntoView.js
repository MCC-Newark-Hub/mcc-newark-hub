import { useEffect, useRef } from "react";

// For a strip of tabs that scrolls sideways (.tab-bar under 1200px): whenever `activeKey` changes,
// scroll the strip, not the page, so the active tab is in view. Returns the ref for the strip.
export function useActiveIntoView(activeKey) {
  const ref = useRef(null);
  useEffect(() => {
    const strip = ref.current;
    if (!strip || strip.scrollWidth <= strip.clientWidth) return;
    const active = strip.querySelector('.active,[aria-selected="true"],[data-active="true"]');
    if (!active) return;
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const left = active.offsetLeft - (strip.clientWidth - active.offsetWidth) / 2;
    if (typeof strip.scrollTo === "function") strip.scrollTo({ left: Math.max(0, left), behavior: reduce ? "auto" : "smooth" });
  }, [activeKey]);
  return ref;
}
