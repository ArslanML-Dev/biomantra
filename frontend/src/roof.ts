// How much rain and sun falls on a roof in a year at a place, from the last five full years, and what a home could collect of it.
import type { Place } from "./places";

export type Climate = { rain: number[]; sun: number[]; driest: number; from: number; to: number }; // per month: mm of rain, kWh of sun on a flat m²

export const RAIN_CAUGHT = 0.8; // tiles 0.8 to 0.9, metal sheet 0.7 to 0.9 (Rainwater Harvesting Trainers' Manual, KUIDFC)
export const M2_PER_KW = 10; // shade-free roof for 1 kW (MNRE)
export const SOLAR_KEPT = 0.75; // our assumption: a quarter is lost to heat, dust, wiring and the inverter
export const KG_CO2_PER_UNIT = 0.727; // average for India's grid, 2023-24 (CEA CO2 baseline database, version 20)
export const MAX_KW = 10; // what we show for one home

export const total = (list: number[]): number => list.reduce((a, b) => a + b, 0);
export const litres = (mm: number, m2: number): number => mm * m2 * RAIN_CAUGHT; // 1 mm on 1 m² is 1 litre
export const kwFor = (m2: number): number => Math.min(MAX_KW, Math.floor(m2 / M2_PER_KW));
export const units = (sun: number, kw: number): number => sun * kw * SOLAR_KEPT;
/** Central help for a home under PM Surya Ghar: Rs 30,000 for each of the first 2 kW, Rs 18,000 for the third. */
export const subsidy = (kw: number): number => Math.min(kw, 2) * 30000 + (kw >= 3 ? 18000 : 0);

type Answer = { daily: { time: string[]; precipitation_sum: (number | null)[]; shortwave_radiation_sum: (number | null)[] } };

/** Averages for each month. Past years don't change, so an answer is kept on this device until the year does. */
export async function fetchClimate(place: Place): Promise<Climate> {
  const to = new Date().getFullYear() - 1, from = to - 4, key = `roof:${place.lat.toFixed(1)},${place.lon.toFixed(1)}`;
  try {
    const kept = JSON.parse(localStorage.getItem(key) ?? "null") as Climate | null;
    if (kept?.to === to) return kept;
  } catch { /* unreadable counts as missing */ }
  const resp = await fetch(`https://archive-api.open-meteo.com/v1/archive?latitude=${place.lat.toFixed(2)}&longitude=${place.lon.toFixed(2)}&start_date=${from}-01-01&end_date=${to}-12-31&daily=precipitation_sum,shortwave_radiation_sum&timezone=Asia%2FKolkata`, { signal: AbortSignal.timeout(20000) });
  if (!resp.ok) throw new Error(`Open-Meteo ${resp.status}`);
  const climate = monthly((await resp.json() as Answer).daily, from, to);
  localStorage.setItem(key, JSON.stringify(climate));
  return climate;
}

/** Five years of days into an average month. Refuses an answer with more than a few days missing, which would look like a dry year. */
export function monthly(daily: Answer["daily"], from: number, to: number): Climate {
  const years = to - from + 1, rain = Array<number>(12).fill(0), sun = Array<number>(12).fill(0), byYear = Array<number>(years).fill(0);
  let missing = 0;
  daily.time.forEach((date, k) => {
    const mm = daily.precipitation_sum[k], mj = daily.shortwave_radiation_sum[k], month = Number(date.slice(5, 7)) - 1;
    if (mm === null || mj === null) { missing++; return; }
    rain[month] += mm / years;
    sun[month] += mj / 3.6 / years; // MJ to kWh
    byYear[Number(date.slice(0, 4)) - from] += mm;
  });
  if (daily.time.length < years * 365 || missing > 10) throw new Error("not enough days");
  return { rain, sun, driest: Math.min(...byYear), from, to };
}
