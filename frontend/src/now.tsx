// The air of this hour at the chosen place, shared by the header and the sky at the top of each page.
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import type { Lang } from "./api";
import { bandOf, hourIn } from "./air";
import { lightAt } from "./haze";
import { chosenPlace, fetchHours, keptHours, samePlace, type Place } from "./places";

type Now = { place: Place; pm: number | null; height: number; hour: number; lang: Lang }; // height: 0 at the horizon, 1 at its highest
const NowContext = createContext<Now | null>(null);
export const useNow = (): Now => useContext(NowContext)!;

/** How high the sun is by day, or the moon by night. */
function heightAt(hour: number): number {
  const up = hour >= 6 && hour < 18 ? hour - 6 : (hour + 6) % 24;
  return Math.sin((up / 12) * Math.PI);
}

/** Holds the air of this hour, and the class that colours the sky. */
export function NowProvider({ lang, className, children }: { lang: Lang; className: string; children: ReactNode }) {
  const { key } = useLocation();
  const [place, setPlace] = useState(chosenPlace);
  const [pm, setPm] = useState<number | null>(() => keptHours(chosenPlace())[0]?.pm25 ?? null);

  // The place may have been changed on the page before.
  useEffect(() => {
    const next = chosenPlace(), kept = keptHours(next)[0];
    setPlace((old) => (samePlace(old, next) ? old : next));
    if (kept) { setPm(kept.pm25); return; }
    let live = true;
    fetchHours([next]).then(([hours]) => live && hours[0] && setPm(hours[0].pm25)).catch(() => undefined);
    return () => { live = false; };
  }, [key]);

  const hour = hourIn(new Date().toISOString()) + 0.5;
  const sky = `tier${pm === null ? 1 : bandOf(pm).tier}${lightAt(hour).night > 0.5 ? " night" : ""}`;
  return <NowContext.Provider value={{ place, pm, height: heightAt(hour), hour, lang }}><div className={`${className} ${sky}`}>{children}</div></NowContext.Provider>;
}
