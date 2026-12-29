// The next 7 days at a place, and which of them bring dangerous weather. Straight from Open-Meteo on this device, no key.
import { TOO_HOT } from "./air";
import { localeOf } from "./tongue";
import type { Lang } from "./api";
import type { Place } from "./places";

export type Day = { date: string; code: number | null; rain: number | null; gust: number | null; feels: number | null; low: number | null };
export type RiskKind = "storm" | "rain" | "heat" | "wind" | "cold";
export type Risk = { kind: RiskKind; name: [string, string]; todo: [string, string]; help?: string };

// Rain: India Meteorological Department (IMD) classes for one day. Wind: gale force on the Beaufort scale. Cold: IMD's cold wave limit on the plains.
export const HEAVY = 64.5, VERY_HEAVY = 115.6, GALE = 62, COLD = 4;
const FRESH_MS = 60 * 60 * 1000;

/** What is dangerous about a day, the most urgent first. Unknown values never count as a danger. */
export function risksOf(d: Day): Risk[] {
  const out: Risk[] = [], rain = d.rain ?? 0;
  if (rain >= HEAVY) out.push({ kind: "rain", help: "flood", name: rain >= VERY_HEAVY ? ["Very heavy rain", "बहुत भारी बारिश"] : ["Heavy rain", "भारी बारिश"],
    todo: ["Low roads can flood. Put off travel if you can, and never cross moving water.", "निचली सड़कों पर पानी भर सकता है। हो सके तो यात्रा टालें और बहता पानी कभी पार न करें।"] });
  if ((d.code ?? 0) >= 95) out.push({ kind: "storm", help: "storm", name: ["Thunderstorm", "आँधी-तूफ़ान और बिजली"],
    todo: ["When you hear thunder, go inside a building. Keep away from trees, poles and open fields.", "गरज सुनते ही पक्की इमारत में जाएँ। पेड़, खंभे और खुले मैदान से दूर रहें।"] });
  if ((d.feels ?? -99) >= TOO_HOT) out.push({ kind: "heat", help: "heat", name: ["Dangerous heat", "ख़तरनाक गर्मी"],
    todo: ["Stay out of the sun from 12 to 3 pm. Drink water even when you aren't thirsty.", "12 से 3 बजे तक धूप से दूर रहें। प्यास न हो तब भी पानी पिएँ।"] });
  if ((d.gust ?? 0) >= GALE) out.push({ kind: "wind", help: "storm", name: ["Very strong wind", "बहुत तेज़ हवा"],
    todo: ["Tie down or bring in loose things. Don't park or stand under trees and hoardings.", "खुला सामान बाँधें या अंदर रखें। पेड़ और होर्डिंग के नीचे न रुकें।"] });
  if ((d.low ?? 99) <= COLD) out.push({ kind: "cold", name: ["Severe cold at night", "रात में कड़ी ठंड"],
    todo: ["Keep children and older people warm. Never burn coal or wood in a closed room.", "बच्चों और बुज़ुर्गों को गर्म रखें। बंद कमरे में कोयला या लकड़ी कभी न जलाएँ।"] });
  return out;
}

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

/** "Today", "Tomorrow" or "Wed 30 Dec". */
export function dayName(date: string, lang: Lang): string {
  const away = Math.round((Date.parse(date) - Date.parse(today())) / 86400000), hi = lang === "hi";
  if (away === 0) return hi ? "आज" : "Today";
  if (away === 1) return hi ? "कल" : "Tomorrow";
  return new Date(`${date}T00:00:00Z`).toLocaleDateString(localeOf(lang), { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}

type Week = { days: Day[]; at: string };
type Answer = { daily: { time: string[]; weather_code: (number | null)[]; precipitation_sum: (number | null)[]; wind_gusts_10m_max: (number | null)[]; apparent_temperature_max: (number | null)[]; temperature_2m_min: (number | null)[] } };

/** The answer kept on this device; anything unreadable counts as missing. */
function read(key: string): Week | null {
  try { return JSON.parse(localStorage.getItem(key) ?? "null") as Week | null; } catch { return null; }
}

/** Seven days from today. An answer under an hour old is used again; without internet, an older one still helps for the days left in it. */
export async function fetchWeek(place: Place): Promise<Week> {
  const key = `week:${place.lat.toFixed(2)},${place.lon.toFixed(2)}`;
  const kept = read(key), left = kept && { ...kept, days: kept.days.filter((d) => d.date >= today()) };
  if (left && left.days.length >= 7 && Date.now() - Date.parse(left.at) < FRESH_MS) return left;
  try {
    const resp = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${place.lat.toFixed(4)}&longitude=${place.lon.toFixed(4)}&daily=weather_code,precipitation_sum,wind_gusts_10m_max,apparent_temperature_max,temperature_2m_min&forecast_days=7&timezone=Asia%2FKolkata`, { signal: AbortSignal.timeout(15000) });
    if (!resp.ok) throw new Error(`Open-Meteo ${resp.status}`);
    const { daily: d } = await resp.json() as Answer;
    const week = { at: new Date().toISOString(), days: d.time.map((date, i): Day => ({ date, code: d.weather_code[i], rain: d.precipitation_sum[i], gust: d.wind_gusts_10m_max[i], feels: d.apparent_temperature_max[i], low: d.temperature_2m_min[i] })) };
    localStorage.setItem(key, JSON.stringify(week));
    return week;
  } catch (e) {
    if (left?.days.length) return left;
    throw e;
  }
}
