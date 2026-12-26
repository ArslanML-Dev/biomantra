// Getting from one place to another: find both ends, ask for the way on foot, by cycle and by road, and work out
// how much PM2.5 each one means for every hour you could leave. Free OpenStreetMap services, called from this device.
import { hottest, hourIn, isBetter, tooHotBy, type Hour } from "./air";
import { BASE, type Point } from "./near";
import { CAMPUS, searchPlaces, type Place } from "./places";
import { BREATH, heatLimit } from "./plan";

export type Mode = "walk" | "cycle" | "ride";
export type Way = { mode: Mode; minutes: number; metres: number; line: [number, number][] };
export const MODES: Record<Mode, { name: [string, string]; path: string; effort: "light" | "moderate" | "rest"; far: number }> = {
  walk: { name: ["Walk", "पैदल"], path: "routed-foot", effort: "light", far: 8000 },
  cycle: { name: ["Cycle", "साइकिल"], path: "routed-bike", effort: "moderate", far: 25000 },
  ride: { name: ["Auto or cab", "ऑटो या कैब"], path: "routed-car", effort: "rest", far: Infinity },
};

type Feature = { properties: Record<string, string | undefined>; geometry: { coordinates: [number, number] } };

/** Streets, stations, buildings and towns in India that match a name, nearest to `around` first. */
export async function findSpots(words: string, around: Point = CAMPUS, signal?: AbortSignal): Promise<Place[]> {
  const q = new URLSearchParams({ q: words, lat: String(around.lat), lon: String(around.lon) });
  const resp = await fetch(`${BASE}/api/find?${q}`, { signal: signal ?? AbortSignal.timeout(12000) }).catch(() => null);
  signal?.throwIfAborted(); // the person typed on: this answer is no longer wanted
  if (!resp?.ok) return searchPlaces(words, false, signal ?? AbortSignal.timeout(8000)); // towns only, but better than nothing
  const { features } = await resp.json() as { features: Feature[] };
  const seen = new Set<string>();
  return features.filter((f) => f.properties.name && f.properties.countrycode === "IN").map((f) => {
    const p = f.properties;
    return { name: p.name!, region: [p.district ?? p.street, p.city, p.state].filter((x, i, all) => x && x !== p.name && all.indexOf(x) === i).slice(0, 2).join(", "),
      lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0] };
  }).filter((p) => { const key = `${p.name}|${p.region}`; return seen.has(key) ? false : seen.add(key); });
}

/** The way there for each mode that makes sense for the distance. A mode that fails is left out. */
export async function findWays(from: Point, to: Point): Promise<Way[]> {
  const ask = async (mode: Mode): Promise<Way> => {
    const url = `https://routing.openstreetmap.de/${MODES[mode].path}/route/v1/driving/${from.lon.toFixed(5)},${from.lat.toFixed(5)};${to.lon.toFixed(5)},${to.lat.toFixed(5)}?overview=simplified&geometries=geojson`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(20000) });
    if (!resp.ok) throw new Error(`OSRM ${resp.status}`);
    const [r] = (await resp.json() as { routes: { duration: number; distance: number; geometry: { coordinates: [number, number][] } }[] }).routes;
    return { mode, minutes: Math.max(1, Math.round(r.duration / 60)), metres: r.distance, line: r.geometry.coordinates.map(([lon, lat]) => [lat, lon]) };
  };
  const all = await Promise.allSettled((Object.keys(MODES) as Mode[]).map(ask));
  const ways = all.flatMap((a) => (a.status === "fulfilled" ? [a.value] : [])).filter((w) => w.metres <= MODES[w.mode].far);
  if (!ways.length) throw new Error("no way found");
  return ways;
}

/** PM2.5 (µg) an adult breathes in on the way when leaving at the start of hour `from`. */
export function wayDose(way: Way, from: number, hours: Hour[]): number {
  let sum = 0, left = way.minutes;
  for (let i = from; left > 0; i++) {
    const minutes = Math.min(60, left);
    sum += hours[Math.min(i, hours.length - 1)].pm25 * BREATH.adult[MODES[way.mode].effort] * minutes;
    left -= minutes;
  }
  return sum;
}

/** The hottest "feels like" on the way when leaving at hour `from`, and whole degrees above what is safe that way of travelling. */
export const wayFeels = (way: Way, from: number, hours: Hour[]): number | undefined => hottest(hours.slice(from, from + Math.ceil(way.minutes / 60)));
export const wayHeat = (way: Way, from: number, hours: Hour[]): number => tooHotBy(wayFeels(way, from, hours), heatLimit(MODES[way.mode].effort));

/** The hour to leave, between 6 am and 9 pm in the next day: out of dangerous heat, then with the least dust. */
export function bestHour(way: Way, hours: Hour[]): number {
  let best = 0, least = Infinity, coolest = Infinity;
  hours.slice(0, 24).forEach((h, i) => {
    if (hourIn(h.t) < 6 || hourIn(h.t) > 20) return;
    const d = wayDose(way, i, hours), heat = wayHeat(way, i, hours);
    if (isBetter(heat, d, coolest, least)) { least = d; coolest = heat; best = i; }
  });
  return best;
}

/** Average the hourly air of the two ends, since a long trip crosses both; for heat the hotter end counts. */
export const between = (a: Hour[], b: Hour[]): Hour[] => a.map((h, i) => ({ t: h.t, pm25: b[i] ? (h.pm25 + b[i].pm25) / 2 : h.pm25, feels: hottest(b[i] ? [h, b[i]] : [h]) }));

/** Turn-by-turn directions in Google Maps. */
export function mapsLink(from: Point, to: Point, mode: Mode): string {
  const q = new URLSearchParams({ api: "1", origin: `${from.lat},${from.lon}`, destination: `${to.lat},${to.lon}`, travelmode: { walk: "walking", cycle: "bicycling", ride: "driving" }[mode] });
  return `https://www.google.com/maps/dir/?${q}`;
}
