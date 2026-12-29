// Places people care about: search for one, keep a short list on this device, and get the hourly air there.
// All of it comes from Open-Meteo on this device (free, no key).
import type { Hour } from "./air";
import { BASE, metres, type Point } from "./near";

export type Place = { name: string; hi?: string; region?: string; lat: number; lon: number };

/** Shown until someone picks a place. */
export const START: Place = { name: "Delhi", hi: "दिल्ली", lat: 28.6519, lon: 77.2315 };
/** Where our own forecast model was trained: same as LAT/LON in the backend config. */
const MODEL_AREA: Place = { name: "Greater Noida", hi: "ग्रेटर नोएडा", region: "Uttar Pradesh", lat: 28.4725, lon: 77.4889 };
/** Offered before someone has saved a place of their own. */
export const SUGGESTED: Place[] = [
  START, { name: "Lucknow", hi: "लखनऊ", region: "Uttar Pradesh", lat: 26.8393, lon: 80.9231 },
  { name: "Mumbai", hi: "मुंबई", region: "Maharashtra", lat: 19.0728, lon: 72.8826 }, { name: "Kolkata", hi: "कोलकाता", region: "West Bengal", lat: 22.5626, lon: 88.363 },
  { name: "Chennai", hi: "चेन्नई", region: "Tamil Nadu", lat: 13.0878, lon: 80.2785 },
];
export const MAX_PLACES = 6;
const SAVED_KEY = "places", CHOSEN_KEY = "place";

export const samePlace = (a: Place, b: Place): boolean => Math.abs(a.lat - b.lat) < 0.01 && Math.abs(a.lon - b.lon) < 0.01;
/** Our own model only knows the air around Greater Noida. */
export const inModelArea = (p: Place): boolean => metres(p, MODEL_AREA) < 40000;
export const placeLabel = (p: Place, hi: boolean): string => (hi && p.hi) || p.name;

/** Read JSON kept on this device; anything unreadable counts as missing. */
function read<T>(key: string): T | null {
  try { return JSON.parse(localStorage.getItem(key) ?? "null") as T | null; } catch { return null; }
}
/** The places this person added. */
export const savedPlaces = (): Place[] => { const list = read<Place[]>(SAVED_KEY); return Array.isArray(list) ? list : []; };
export const savePlaces = (places: Place[]): void => localStorage.setItem(SAVED_KEY, JSON.stringify(places));
/** The place chosen last, shared by every page. "Campus" is what the first version called Greater Noida. */
export const chosenPlace = (): Place => { const p = read<Place>(CHOSEN_KEY); return !p ? START : p.name === "Campus" ? MODEL_AREA : p; };
export const choosePlace = (place: Place): void => localStorage.setItem(CHOSEN_KEY, JSON.stringify(place));

/** The state a place is in, among the groups people can join: the last part of its region. */
export const stateOf = <T extends { name: string }>(groups: T[], p: Place): T | undefined => {
  const state = (p.region ?? p.name).split(",").pop()!.trim();
  return groups.find((g) => g.name === state);
};

type Found = { name: string; latitude: number; longitude: number; admin1?: string; admin2?: string };

/** Places in India that match a name, best first. */
export async function searchPlaces(words: string, hi: boolean, signal: AbortSignal): Promise<Place[]> {
  const q = new URLSearchParams({ name: words, count: "6", language: hi ? "hi" : "en", format: "json", countryCode: "IN" });
  const resp = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${q}`, { signal });
  if (!resp.ok) throw new Error(`Open-Meteo ${resp.status}`);
  const { results = [] } = await resp.json() as { results?: Found[] };
  return results.map((r) => ({ name: r.name, region: [r.admin2, r.admin1].filter((x) => x && x !== r.name).join(", "), lat: r.latitude, lon: r.longitude }));
}

type Feature = { properties: Record<string, string | undefined>; geometry: { coordinates: [number, number] } };

/** Villages, streets, stations, buildings and towns in India that match a name. */
export async function findSpots(words: string, around: Point = START, signal?: AbortSignal): Promise<Place[]> {
  const q = new URLSearchParams({ q: words, lat: String(around.lat), lon: String(around.lon) });
  const resp = await fetch(`${BASE}/api/find?${q}`, { signal: signal ?? AbortSignal.timeout(12000) }).catch(() => null);
  signal?.throwIfAborted(); // the person typed on: this answer is no longer wanted
  if (!resp?.ok) return [];
  const { features } = await resp.json() as { features: Feature[] };
  const seen = new Set<string>();
  return features.filter((f) => f.properties.name && f.properties.countrycode === "IN").map((f) => {
    const p = f.properties;
    return { name: p.name!, region: [p.district ?? p.street, p.city, p.state].filter((x, i, all) => x && x !== p.name && all.indexOf(x) === i).slice(0, 2).join(", "),
      lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0] };
  }).filter((p) => { const key = `${p.name}|${p.region}`; return seen.has(key) ? false : seen.add(key); });
}

/** Villages, towns, streets and landmarks in India: the list of towns first, then the map for what it does not know. */
export async function findPlaces(words: string, hi: boolean, signal: AbortSignal): Promise<Place[]> {
  const towns = await searchPlaces(words, hi, signal).catch((e: Error) => { if (signal.aborted) throw e; return null; });
  if (towns && towns.length >= 3) return towns;
  const spots = await findSpots(words, chosenPlace(), signal).catch((e: Error) => { if (signal.aborted) throw e; return []; });
  if (!towns && !spots.length) throw new Error("search is not answering");
  return [...(towns ?? []), ...spots.filter((s) => !towns?.some((p) => samePlace(p, s)))].slice(0, 7);
}

type HourlyHeat = { hourly: { time: string[]; apparent_temperature: (number | null)[] } };
type HourlyAnswer = { hourly: { time: string[]; pm2_5: (number | null)[] } };

const AIR_KEY = "air:";
const airKey = (p: Place) => `${AIR_KEY}${p.lat.toFixed(2)},${p.lon.toFixed(2)}`;
const fromNow = (hours: Hour[]): Hour[] => {
  const from = Math.floor(Date.now() / 3600000) * 3600000;
  return hours.filter((h) => new Date(h.t).getTime() >= from).slice(0, 36);
};

/** The hours still ahead for a place, from the copy on this device. */
export const keptHours = (p: Place): Hour[] => fromNow(read<Hour[]>(airKey(p)) ?? []);

/** The average PM2.5 of a day in India (0 = today, 1 = tomorrow) from the copy on this device; null when too few hours are known. */
export function dayMean(p: Place, daysAhead: number): number | null {
  const day = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }), wanted = day(new Date(Date.now() + daysAhead * 86400000));
  const hours = (read<Hour[]>(airKey(p)) ?? []).filter((h) => day(new Date(h.t)) === wanted);
  return hours.length < 12 ? null : hours.reduce((sum, h) => sum + h.pm25, 0) / hours.length;
}

/** "Feels like" for each place, by hour. Without an answer the air still shows, so this never fails. */
async function fetchHeat(where: string): Promise<Map<string, number>[]> {
  try {
    const resp = await fetch(`https://api.open-meteo.com/v1/forecast?${where}&hourly=apparent_temperature&forecast_days=3&timezone=GMT`, { signal: AbortSignal.timeout(8000) });
    if (!resp.ok) return [];
    const body = await resp.json() as HourlyHeat | HourlyHeat[];
    return (Array.isArray(body) ? body : [body]).map(({ hourly }) => new Map(hourly.time.flatMap((time, k) => {
      const feels = hourly.apparent_temperature[k];
      return feels === null ? [] : [[time, feels] as const];
    })));
  } catch { return []; }
}

/** Hourly PM2.5 (and heat, unless not wanted) from this hour on, up to 36 hours, for each place in order. One request for all of them.
 *  The answer is kept on this device; without internet the hours still ahead come from there. */
export async function fetchHours(places: Place[], withHeat = true): Promise<Hour[][]> {
  const list = (pick: (p: Place) => number) => places.map((p) => pick(p).toFixed(4)).join(",");
  const where = `latitude=${list((p) => p.lat)}&longitude=${list((p) => p.lon)}`;
  const url = `https://air-quality-api.open-meteo.com/v1/air-quality?${where}&hourly=pm2_5&forecast_days=3&timezone=GMT`;
  try {
    const [resp, heat] = await Promise.all([fetch(url, { signal: AbortSignal.timeout(20000) }), withHeat ? fetchHeat(where) : []]);
    if (!resp.ok) throw new Error(`Open-Meteo ${resp.status}`);
    const body = await resp.json() as HourlyAnswer | HourlyAnswer[]; // one place gives an object, several give a list
    return (Array.isArray(body) ? body : [body]).map(({ hourly }, i) => {
      const hours = hourly.time.flatMap((time, k): Hour[] => {
        const pm25 = hourly.pm2_5[k];
        return pm25 === null ? [] : [{ t: `${time}:00Z`, pm25, feels: heat[i]?.get(time) }];
      });
      if (places.length <= MAX_PLACES + 1) localStorage.setItem(airKey(places[i]), JSON.stringify(hours));
      return fromNow(hours);
    });
  } catch (e) {
    const kept = places.map(keptHours);
    if (kept.every((h) => h.length >= 24)) return kept;
    throw e;
  }
}
