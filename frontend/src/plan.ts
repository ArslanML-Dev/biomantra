// The sums behind "Plan my day": how much PM2.5 a person breathes in while outside, and when that is least
// without sending anyone out in dangerous heat.
import { TOO_HOT, TOO_HOT_FOR_EFFORT, hottest, isBetter, tooHotBy, type Hour } from "./air";

export type Kind = "walk" | "run" | "play" | "cycle" | "sit";
export type Who = "adult" | "child";
export type Activity = { id: number; kind: Kind; slot: number; minutes: number; mask: boolean }; // slot: half hours after midnight in India, 0-47

export const KINDS: Record<Kind, { name: [string, string]; effort: Effort; minutes: number }> = {
  walk: { name: ["Walk", "सैर"], effort: "light", minutes: 60 },
  run: { name: ["Run", "दौड़"], effort: "high", minutes: 30 },
  play: { name: ["Outdoor game", "बाहर खेल"], effort: "moderate", minutes: 90 },
  cycle: { name: ["Cycle ride", "साइकिल"], effort: "moderate", minutes: 30 },
  sit: { name: ["Sit outside", "बाहर बैठना"], effort: "rest", minutes: 60 },
};
export type Effort = "rest" | "light" | "moderate" | "high";
// Air breathed in, m³ per minute: means from US EPA Exposure Factors Handbook (2011), table 6-2, ages 21-31 and 6-11.
export const BREATH: Record<Who, Record<Effort, number>> = {
  adult: { rest: 0.0042, light: 0.012, moderate: 0.026, high: 0.05 },
  child: { rest: 0.0048, light: 0.011, moderate: 0.022, high: 0.042 },
};
const MASK_LETS_IN = 0.1; // a well-fitted N95 cuts what you breathe about tenfold (OSHA assigned protection factor 10)
/** µg breathed in 24 h at the WHO daily guideline: 15 µg/m³ times the day's air (EPA table 6-1, ages 21-31 and 6-11). */
export const WHO_DAY: Record<Who, number> = { adult: 15 * 15.7, child: 15 * 12 };
export const SLOTS = 48;
const STEP_MIN = 30;

/** The half hour of the day in India at which the list starts. India is 5:30 ahead, so UTC hours begin at half past. */
const firstSlot = (hours: Hour[]): number => (Math.floor(new Date(hours[0].t).getTime() / (STEP_MIN * 60000)) + 11) % SLOTS;
/** Half hours from the first hour of the list to the activity; the list starts now and covers the next 24 hours. */
export const offsetOf = (slot: number, hours: Hour[]): number => (slot - firstSlot(hours) + SLOTS) % SLOTS;
export const slotAt = (offset: number, hours: Hour[]): number => (firstSlot(hours) + offset) % SLOTS;
/** When a half hour of the list begins. */
export const timeAt = (offset: number, hours: Hour[]): Date => new Date(new Date(hours[0].t).getTime() + offset * STEP_MIN * 60000);

/** PM2.5 (µg) breathed in during one activity that starts `offset` half hours from now. */
export function dose(a: Pick<Activity, "kind" | "minutes" | "mask">, offset: number, hours: Hour[], who: Who): number {
  let sum = 0;
  for (let k = 0; k < a.minutes / STEP_MIN; k++) {
    const hour = hours[Math.min(hours.length - 1, Math.floor((offset + k) / 2))];
    sum += hour.pm25 * BREATH[who][KINDS[a.kind].effort] * STEP_MIN;
  }
  return a.mask ? sum * MASK_LETS_IN : sum;
}

/** "Feels like" from which this effort is risky. */
export const heatLimit = (effort: Effort): number => (effort === "moderate" || effort === "high" ? TOO_HOT_FOR_EFFORT : TOO_HOT);
/** The hottest "feels like" during one activity that starts `offset` half hours from now. */
export const feelsDuring = (a: Pick<Activity, "minutes">, offset: number, hours: Hour[]): number | undefined =>
  hottest(hours.slice(Math.floor(offset / 2), Math.ceil((offset + a.minutes / STEP_MIN) / 2)));
/** Whole degrees above what is safe for this activity; 0 when it is fine. */
export const heatOf = (a: Pick<Activity, "kind" | "minutes">, offset: number, hours: Hour[]): number => tooHotBy(feelsDuring(a, offset, hours), heatLimit(KINDS[a.kind].effort));
export const totalHeat = (plan: Activity[], hours: Hour[]): number => plan.reduce((sum, a) => sum + heatOf(a, offsetOf(a.slot, hours), hours), 0);

/** The whole plan, in µg. */
export const totalDose = (plan: Activity[], hours: Hour[], who: Who): number =>
  plan.reduce((sum, a) => sum + dose(a, offsetOf(a.slot, hours), hours, who), 0);

/** Average PM2.5 during one activity. */
export function meanDuring(a: Activity, hours: Hour[]): number {
  const from = offsetOf(a.slot, hours), n = a.minutes / STEP_MIN;
  let sum = 0;
  for (let k = 0; k < n; k++) sum += hours[Math.min(hours.length - 1, Math.floor((from + k) / 2))].pm25;
  return sum / n;
}

/** Move every activity to its best free time between 6 am and 9 pm: out of the heat first, then the cleanest air; the hardest effort chooses first. */
export function cleanestPlan(plan: Activity[], hours: Hour[], who: Who): Activity[] {
  const taken = new Set<number>();
  const moved = new Map<number, number>();
  const cost = (a: Activity) => a.minutes * BREATH[who][KINDS[a.kind].effort];
  for (const a of [...plan].sort((x, y) => cost(y) - cost(x))) {
    const n = a.minutes / STEP_MIN;
    let best = -1, least = Infinity, coolest = Infinity;
    for (let from = 0; from < SLOTS; from++) {
      const slot = slotAt(from, hours);
      if (slot < 12 || slot + n > 42 || from + n > SLOTS) continue;
      if (Array.from({ length: n }, (_, k) => taken.has(from + k)).some(Boolean)) continue;
      const d = dose(a, from, hours, who), heat = heatOf(a, from, hours);
      if (isBetter(heat, d, coolest, least)) { least = d; coolest = heat; best = from; }
    }
    if (best < 0) { moved.set(a.id, a.slot); continue; } // the day is full: leave it where it is
    for (let k = 0; k < n; k++) taken.add(best + k);
    moved.set(a.id, slotAt(best, hours));
  }
  return plan.map((a) => ({ ...a, slot: moved.get(a.id)! }));
}

const PLAN_KEY = "plan";
export type SavedPlan = { who: Who; plan: Activity[] };
/** The plan kept on this device, or a walk at 7 am and a game at 6 pm to start with. */
export function savedPlan(): SavedPlan {
  try {
    const saved = JSON.parse(localStorage.getItem(PLAN_KEY) ?? "null") as SavedPlan | null;
    if (saved && Array.isArray(saved.plan) && saved.plan.every((a) => KINDS[a.kind] && a.slot >= 0 && a.slot < SLOTS)) return saved;
  } catch { /* unreadable: start fresh */ }
  return { who: "adult", plan: [{ id: 1, kind: "walk", slot: 14, minutes: 60, mask: false }, { id: 2, kind: "play", slot: 36, minutes: 90, mask: false }] };
}
export const savePlan = (saved: SavedPlan): void => localStorage.setItem(PLAN_KEY, JSON.stringify(saved));

/** Google Calendar's "new event" page, filled in. It opens on the website and in the phone app. */
export function calendarLink(title: string, start: Date, minutes: number, details = "", location = ""): string {
  const stamp = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, "");
  const q = new URLSearchParams({ action: "TEMPLATE", text: title, dates: `${stamp(start)}/${stamp(new Date(start.getTime() + minutes * 60000))}`, details, location });
  return `https://calendar.google.com/calendar/render?${q}`;
}

/** Add one outing to the plan kept on this device; the last one makes room when the list is full. */
export function addToPlan(a: Omit<Activity, "id">, who: Who, most = 6): void {
  const { plan } = savedPlan();
  savePlan({ who, plan: [...plan.slice(0, most - 1), { ...a, id: Math.max(0, ...plan.map((p) => p.id)) + 1 }] });
}
