// Tomorrow's air for any place in India, from the hours already on this device. Near Greater Noida our own model answers instead.
import { cachedForecast, factsOf, type Facts, type Lang } from "./api";
import { bandOf } from "./air";
import { chosenPlace, dayMean, inModelArea, keptHours, type Place } from "./places";

export type Outlook = { today: number; tomorrow: number; way: "worse" | "better" | "same" };

/** Average PM2.5 of today and tomorrow, and which way it goes (a change under 10% counts as the same). */
export function outlookFor(place: Place): Outlook | null {
  const today = dayMean(place, 0) ?? keptHours(place)[0]?.pm25 ?? null, tomorrow = dayMean(place, 1);
  if (today === null || tomorrow === null) return null;
  return { today, tomorrow, way: tomorrow > today * 1.1 ? "worse" : tomorrow < today * 0.9 ? "better" : "same" };
}

/** What the AI is told about tomorrow at a place. */
export function outlookFacts(place: Place, o: Outlook): Facts {
  return { pm25_now: o.today, pm25_tomorrow: o.tomorrow, place: `${place.name}${place.region ? `, ${place.region}` : ""}`.slice(0, 60),
    reason: `The CAMS model expects an average of ${o.tomorrow.toFixed(0)} tomorrow (${bandOf(o.tomorrow).name}) against ${o.today.toFixed(0)} today.` };
}

/** The facts for the chosen place, or null when nothing is known yet. */
export function factsHere(lang: Lang): Facts | null {
  const place = chosenPlace(), ours = inModelArea(place) ? cachedForecast(lang) : null, o = outlookFor(place);
  return ours ? { ...factsOf(ours), place: "Greater Noida, Uttar Pradesh" } : o && outlookFacts(place, o);
}
