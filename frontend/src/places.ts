// Places people care about: search for one, keep a short list on this device, and get the hourly air there.
// All of it comes from Open-Meteo on this device (free, no key).
import type { Hour } from "./air";

export type Place = { name: string; hi?: string; region?: string; lat: number; lon: number };

export const CAMPUS: Place = { name: "Campus", hi: "कैंपस", lat: 28.4725, lon: 77.4889 }; // same default as backend config LAT/LON
/** Offered before someone has saved a place of their own. */
export const SUGGESTED: Place[] = [
  { name: "Delhi", hi: "दिल्ली", lat: 28.6519, lon: 77.2315 }, { name: "Lucknow", hi: "लखनऊ", lat: 26.8393, lon: 80.9231 },
  { name: "Mumbai", hi: "मुंबई", lat: 19.0728, lon: 72.8826 }, { name: "Bengaluru", hi: "बेंगलुरु", lat: 12.9719, lon: 77.5937 },
];
export const MAX_PLACES = 6;
const SAVED_KEY = "places", CHOSEN_KEY = "place";

export const samePlace = (a: Place, b: Place): boolean => Math.abs(a.lat - b.lat) < 0.01 && Math.abs(a.lon - b.lon) < 0.01;
export const placeLabel = (p: Place, hi: boolean): string => (hi && p.hi) || p.name;

/** Read JSON kept on this device; anything unreadable counts as missing. */
function read<T>(key: string): T | null {
  try { return JSON.parse(localStorage.getItem(key) ?? "null") as T | null; } catch { return null; }
}
/** The places this person added. The campus is always in the list and is not stored. */
export const savedPlaces = (): Place[] => { const list = read<Place[]>(SAVED_KEY); return Array.isArray(list) ? list : []; };
export const savePlaces = (places: Place[]): void => localStorage.setItem(SAVED_KEY, JSON.stringify(places));
/** The place chosen last, shared by the Air and Plan pages. */
export const chosenPlace = (): Place => read<Place>(CHOSEN_KEY) ?? CAMPUS;
export const choosePlace = (place: Place): void => localStorage.setItem(CHOSEN_KEY, JSON.stringify(place));

type Found = { name: string; latitude: number; longitude: number; admin1?: string; admin2?: string };

/** Places in India that match a name, best first. */
export async function searchPlaces(words: string, hi: boolean, signal: AbortSignal): Promise<Place[]> {
  const q = new URLSearchParams({ name: words, count: "6", language: hi ? "hi" : "en", format: "json", countryCode: "IN" });
  const resp = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${q}`, { signal });
  if (!resp.ok) throw new Error(`Open-Meteo ${resp.status}`);
  const { results = [] } = await resp.json() as { results?: Found[] };
  return results.map((r) => ({ name: r.name, region: [r.admin2, r.admin1].filter((x) => x && x !== r.name).join(", "), lat: r.latitude, lon: r.longitude }));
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
