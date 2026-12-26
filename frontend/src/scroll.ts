// Pages open at the top; Back and Forward return to where the person was reading.
import { useEffect, useRef } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

const WAIT_MS = 2000; // how long a page may take to grow back to its old length

export function useScrollMemory(): void {
  const { key, pathname } = useLocation();
  const how = useNavigationType();
  const places = useRef(new Map<string, number>());
  const last = useRef("");

  useEffect(() => { history.scrollRestoration = "manual"; }, []);
  useEffect(() => {
    const samePage = last.current === pathname, spot = how === "POP" ? places.current.get(key) : undefined;
    last.current = pathname;
    let waiting = 0;
    const until = performance.now() + WAIT_MS;
    /** Lists load after the page opens, so keep trying until it is long enough. */
    const back = () => {
      window.scrollTo(0, spot ?? 0);
      if (spot && Math.abs(window.scrollY - spot) > 2 && performance.now() < until) waiting = requestAnimationFrame(back);
    };
    if (spot !== undefined || !samePage) back();
    const keep = () => { places.current.set(key, window.scrollY); };
    const stop = () => cancelAnimationFrame(waiting); // the person scrolls: leave the page to them
    const start = requestAnimationFrame(() => window.addEventListener("scroll", keep, { passive: true }));
    window.addEventListener("wheel", stop, { passive: true });
    window.addEventListener("touchstart", stop, { passive: true });
    return () => {
      cancelAnimationFrame(start); stop();
      window.removeEventListener("scroll", keep); window.removeEventListener("wheel", stop); window.removeEventListener("touchstart", stop);
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
}
