// Pull the photo down on a phone and it stretches with the finger; far enough, letting go refreshes the air.
import { useEffect, useRef } from "react";
import { reducedMotion } from "./hooks";

const FAR = 78; // stretched pixels that count as a refresh

export function usePull(onRefresh: () => void) {
  const latest = useRef(onRefresh);
  latest.current = onRefresh;
  useEffect(() => {
    const page = document.documentElement, view = document.querySelector<HTMLElement>(".view.today");
    if (!view) return;
    let from: { x: number; y: number } | null = null, pulled = 0;
    const set = (px: number) => { pulled = px; view.style.setProperty("--pull", String(px)); view.classList.toggle("far", px >= FAR); };
    const down = (e: TouchEvent) => {
      const on = e.target as HTMLElement;
      from = window.scrollY <= 0 && e.touches.length === 1 && !on.closest("input, .menu, .sheet") ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
    };
    const move = (e: TouchEvent) => {
      if (!from) return;
      const dy = e.touches[0].clientY - from.y, dx = Math.abs(e.touches[0].clientX - from.x);
      if (!pulled && (dy < 8 || dx > dy)) { if (dy < 0 || dx > 12) from = null; return; }
      view.classList.add("pulling");
      set(Math.max(0, 150 * (1 - Math.exp(-dy / 190)))); // the further it goes, the harder it pulls back
    };
    const up = () => {
      if (pulled >= FAR) { navigator.vibrate?.(10); latest.current(); }
      from = null;
      view.classList.remove("pulling");
      set(0);
    };
    page.classList.add("pullable"); // stops the browser's own pull to refresh
    if (reducedMotion()) return () => page.classList.remove("pullable");
    view.addEventListener("touchstart", down, { passive: true });
    view.addEventListener("touchmove", move, { passive: true });
    view.addEventListener("touchend", up);
    view.addEventListener("touchcancel", up);
    return () => {
      page.classList.remove("pullable");
      view.removeEventListener("touchstart", down); view.removeEventListener("touchmove", move);
      view.removeEventListener("touchend", up); view.removeEventListener("touchcancel", up);
    };
  }, []);
}
