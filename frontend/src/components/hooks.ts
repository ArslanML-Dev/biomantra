// The user's reduced-motion setting.

/** True when the user asked the OS for less motion. */
export const reducedMotion = (): boolean =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
