// Small calculations on hourly PM2.5 and heat: CPCB bands, clock labels and the best stretch of the day.
import type { Lang } from "./api";

export type Hour = { t: string; pm25: number; feels?: number }; // feels: "feels like" °C; missing when the weather service gave no answer
export type Window = { start: string; end: string; pm25: number; feels?: number }; // feels: the hottest hour in it

// Heat comes before dust when a time is picked. 41 °C is where the NOAA heat index says "danger"; 32 °C is "extreme caution",
// when long effort brings cramps and exhaustion.
export const TOO_HOT = 41, TOO_HOT_FOR_EFFORT = 32;
/** The hottest "feels like" among some hours, if known. */
export function hottest(hours: Hour[]): number | undefined {
  const known = hours.flatMap((h) => (h.feels === undefined ? [] : [h.feels]));
  return known.length ? Math.max(...known) : undefined;
}
/** Whole degrees above the limit; 0 when it is fine or not known. */
export const tooHotBy = (feels: number | undefined, limit: number): number => (feels === undefined || feels < limit ? 0 : Math.floor(feels - limit) + 1);
/** Is this time better? Less dangerous heat first, then less dust. */
export const isBetter = (heat: number, dust: number, bestHeat: number, bestDust: number): boolean => heat < bestHeat || (heat === bestHeat && dust < bestDust - 1e-9);
/** Said wherever a time is recommended without knowing the heat. */
export const heatMissing = (hours: Hour[], lang: Lang): string => (!hours.length || hottest(hours) !== undefined ? ""
  : lang === "hi" ? "गर्मी का अनुमान अभी नहीं मिला, इसलिए यह समय सिर्फ़ धूल देखकर चुना है।" : "The heat forecast isn't available right now, so this looks at dust only.");

// CPCB PM2.5 bands (upper bound, name, tier), same as backend forecast.BANDS.
const BANDS: [number, string, number][] = [
  [30, "Good", 1], [60, "Satisfactory", 1], [90, "Moderately polluted", 2], [120, "Poor", 3], [250, "Very poor", 4], [Infinity, "Severe", 4],
];
/** CPCB category name (English, as the backend sends it) and advice tier 1-4 for a PM2.5 value. */
export function bandOf(pm: number): { name: string; tier: number } {
  const [, name, tier] = BANDS.find(([top]) => pm <= top)!;
  return { name, tier };
}

/** How much dust to show for a PM2.5 value: 0 up to 70, 1 from 210 up. */

const IST = "Asia/Kolkata";
const locale = (lang: Lang) => (lang === "hi" ? "hi-IN" : "en-IN");
/** Hour of the day in India, 0-23. */
export const hourIn = (iso: string): number =>
  Number(new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", hour12: false, timeZone: IST }).slice(0, 2)) % 24;
/** "2 pm" in India time. */
export const clock = (iso: string, lang: Lang): string => {
  if (lang === "hi") return `${hourIn(iso)}:00`;
  const h = hourIn(iso);
  return `${h % 12 || 12}\u00a0${h < 12 ? "am" : "pm"}`;
};
/** "Thu 2 pm", for readings from another day. */
export const dayClock = (iso: string, lang: Lang): string =>
  `${new Date(iso).toLocaleDateString(locale(lang), { weekday: "short", timeZone: IST })} ${clock(iso, lang)}`;
/** Same calendar day in India as `now`. */
export const isToday = (iso: string, now = new Date()): boolean => {
  const day = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: IST });
  return day(new Date(iso)) === day(now);
};
/** "24 Dec, 2:10 pm" in India time. */
export const dateTime = (iso: string, lang: Lang): string =>
  new Date(iso).toLocaleString(locale(lang), { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: IST });
/** "24 Dec" in India time. */
export const dayMonth = (iso: string, lang: Lang): string =>
  new Date(iso).toLocaleDateString(locale(lang), { day: "numeric", month: "short", timeZone: IST });

const plusHours = (iso: string, n: number) => new Date(new Date(iso).getTime() + n * 3600000).toISOString();

/** Best `length` hours in a row among the next 24 h, between 6 am and 9 pm: out of dangerous heat, then the cleanest air. */
export function cleanest(hours: Hour[], length: number, limit = TOO_HOT): Window | null {
  let best: Window | null = null, bestHeat = Infinity;
  const day = hours.slice(0, 24);
  for (let i = 0; i + length <= day.length; i++) {
    const from = hourIn(day[i].t);
    if (from < 6 || from + length > 21) continue;
    const part = day.slice(i, i + length), mean = part.reduce((sum, h) => sum + h.pm25, 0) / length, feels = hottest(part);
    const heat = tooHotBy(feels, limit);
    if (!best || isBetter(heat, mean, bestHeat, best.pm25)) { best = { start: day[i].t, end: plusHours(day[i].t, length), pm25: mean, feels }; bestHeat = heat; }
  }
  return best;
}

/** "2 to 4 pm" or "11 am to 1 pm"; the joining word depends on the sentence. */
export function span(w: { start: string; end: string }, lang: Lang, join?: string): string {
  const a = clock(w.start, lang), b = clock(w.end, lang);
  if (lang === "hi") return `${a} ${join ?? "से"} ${b}`;
  const short = a.slice(-2) === b.slice(-2) ? a.slice(0, -3) : a;
  return `${short} ${join ?? "to"} ${b}`;
}
