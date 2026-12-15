// Small shared hooks: animated numbers and the user's reduced-motion setting.
import { useEffect, useRef, useState } from "react";

/** True when the user asked the OS for less motion. */
export const reducedMotion = (): boolean =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Animate a number from its previous value to `target` (ease-out, ~0.9 s); jumps straight there with reduced motion. */
export function useCountUp(target: number, ms = 900): number {
  const [value, setValue] = useState(reducedMotion() ? target : 0);
  const from = useRef(value);
  useEffect(() => {
    if (reducedMotion()) { setValue(target); return; }
    const start = performance.now();
    const begin = from.current;
    let frame = 0;
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / ms);
      const v = begin + (target - begin) * (1 - Math.pow(1 - k, 3));
      from.current = v;
      setValue(v);
      if (k < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target, ms]);
  return value;
}
