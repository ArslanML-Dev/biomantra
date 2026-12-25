// Fetch helpers for the Bio Mantra backend (SPEC §9).
import { Capacitor } from "@capacitor/core";
import { solvePow } from "./pow";

const SERVER_KEY = "serverUrl";
const DEPLOYED_SITE_HOST = "biomantra.vercel.app";

/** True for laptop/LAN addresses: localhost, 127.x, 10.x, 172.16–31.x and 192.168.x. */
export function isPrivateAddress(url: string): boolean {
  let host: string;
  try {
    host = new URL(normalizeServerUrl(url)).hostname;
  } catch {
    return false;
  }
  return host === "localhost" || host === "[::1]" || /^(127|10)\./.test(host) ||
    /^192\.168\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host);
}

/** True if this saved/typed server address is ignored here: the public website never uses a LAN address. */
export const ignoredHere = (url: string): boolean =>
  location.hostname === DEPLOYED_SITE_HOST && isPrivateAddress(url);

/** Backend URL: the one saved in Settings (unless it is a LAN address on the public website),
 *  else (laptop dev website) same host on port 8000, else VITE_API_URL. */
export function apiUrl(): string {
  const saved = localStorage.getItem(SERVER_KEY);
  if (saved && !ignoredHere(saved)) return saved;
  if (import.meta.env.DEV && !Capacitor.isNativePlatform()) return `${location.protocol}//${location.hostname}:8000`;
  return (import.meta.env.VITE_API_URL ?? "http://localhost:8000").replace(/\/$/, "");
}

/** Clean up a typed server address: add http:// if missing, drop a trailing slash. */
export function normalizeServerUrl(value: string): string {
  const url = value.trim().replace(/\/+$/, "");
  return /^https?:\/\//i.test(url) ? url : `http://${url}`;
}

/** Save a server URL on this device, or clear it (empty string) to use the default. */
export function saveServerUrl(value: string): void {
  if (value.trim()) localStorage.setItem(SERVER_KEY, normalizeServerUrl(value));
  else localStorage.removeItem(SERVER_KEY);
}

/** Send one /health request without waiting for it, so a sleeping free server starts booting early. */
export function wakeServer(): void {
  fetch(`${apiUrl()}/health`, { signal: AbortSignal.timeout(90000) }).catch(() => undefined);
}

/** True if GET {url}/health answers {"ok": true} within 5 s. */
export async function testServer(url: string): Promise<boolean> {
  try {
    const resp = await fetch(`${normalizeServerUrl(url)}/health`, { signal: AbortSignal.timeout(5000) });
    return resp.ok && (await resp.json()).ok === true;
  } catch {
    return false;
  }
}

export type Lang = "en" | "hi";
export type Forecast = {
  location: { lat: number; lon: number }; generated_at: string; stale?: boolean;
  pm25_now: number; pm25_tomorrow: number; category: string; tier: number; color: string;
  reason: string; tip: string; disclaimer: string; model: { name: string; test_mae: number };
  history?: { t: string; pm25: number }[];
  outlook?: { t: string; pm25: number }[]; // next 36 h, Open-Meteo CAMS (not our model)
  best_window?: { start: string; end: string; pm25: number; category: string } | null;
  outlook_source?: string;
};
export type Facts = { pm25_now: number; pm25_tomorrow: number; reason: string };
export type Brief = {
  headline: string; summary: string; actions: string[]; eco_challenge: string; disclaimer: string;
  source: "gemini" | "offline"; model: string | null; cached?: boolean;
};
export type ChatTurn = { role: "user" | "assistant"; text: string };
export type AskReply = { answer: string; source: "gemini" | "offline"; model: string | null };
export type User = { id: number; name: string; institution_id: number; institution: string };
export type ModelScores = {
  mae: number; rmse: number; r2: number; acc_cat: number; macro_f1: number; recall_poor_plus: number;
};
export type Experiment = {
  target: "t24" | "mean24"; future_weather: boolean;
  val_mae: Record<"persistence" | "linear" | "lightgbm", number>;
  test: Record<"persistence" | "linear" | "lightgbm", ModelScores>;
};
export type Metrics = {
  data_source: string; rows: number; test_period: [string, string]; best_iteration: number;
  model: { kind: string; target: "t24" | "mean24"; future_weather: boolean; target_label: string };
  persistence: ModelScores; linear: ModelScores; lightgbm: ModelScores; experiments: Experiment[];
};
export type Meta = {
  users: User[]; institutions: { id: number; name: string }[]; model_metrics: Metrics;
  location: { lat: number; lon: number };
};
export type LeaderRow = {
  rank: number; id: number; name: string; points_total: number; points_week: number; goal: number; progress: number;
};
export type Hotspot = {
  id: number; lat: number; lon: number; created_at: string; open: boolean; cleaned_at: string | null; photo_url?: string | null;
};
export type MyAction = {
  id: number; action_type: string; status: ActionResult["status"]; points: number; confidence: number | null;
  reasons: string[]; server_time: string; photo_url: string;
};
export type ReviewAdvice = {
  suggestion: "approve" | "reject"; confidence: "low" | "medium" | "high"; reason: string; red_flags: string[];
  source: "gemini" | "offline"; model: string | null;
};
export type Digest = { title: string; lines: string[]; source: "gemini" | "offline"; model: string | null };
export type EnvExplain = { headline: string; points: string[]; do_now: string[]; source: "gemini" | "offline"; model: string | null };
export type EnvFacts = {
  aqi: number; band: string; uv: number; feels_like: number; humidity: number; place: string;
  readings: { key: string; value: number; index: number }[];
};
export type Stats = {
  actions: Record<"approved" | "needs_review" | "rejected", number>;
  approved_by_type: Record<string, number>;
  hotspots: { reported: number; cleaned: number; open: number };
  median_hours_to_clean: number | null; active_this_week: number; points_total: number;
};
export type Detection = { name: string; conf: number; box: number[] };
export type ActionResult = {
  id: number; status: "approved" | "needs_review" | "rejected"; confidence: number | null;
  points: number; reasons: string[]; detections: Detection[];
};
export type ReviewItem = {
  id: number; user_name: string; action_type: string; confidence: number; server_time: string;
  photo_url: string; before_photo_url: string | null; detections: Detection[]; reasons: string[];
};

/** The readable part of an error body: FastAPI's {"detail": "..."} text, else the body as it is. */
function errorText(body: string): string {
  try {
    const detail = (JSON.parse(body) as { detail?: unknown }).detail;
    return typeof detail === "string" ? detail : body;
  } catch {
    return body;
  }
}

/** An answer from the server that says no; the message is written for people. */
export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

/** Fetch JSON from the API; throw an ApiError with the server's message on failure. */
async function request<T>(path: string, init?: RequestInit, base = apiUrl()): Promise<T> {
  let resp: Response;
  try {
    resp = await fetch(base + path, { ...init, signal: AbortSignal.timeout(60000) });
  } catch {
    throw new Error("We can't reach the server. It sleeps when nobody is using it, so please try again in a minute.");
  }
  if (!resp.ok) throw new ApiError(errorText(await resp.text()), resp.status);
  return resp.json() as Promise<T>;
}

/** Admin calls go through the website's own address (/api/admin → backend, see vercel.json and vite.config.ts),
 *  so the sign-in cookie is first-party and page scripts can never read it. */
function admin<T>(path: string, body?: unknown): Promise<T> {
  const init = body === undefined ? {} : {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  };
  return request<T>(`/admin${path}`, init, "/api");
}

const WEATHER_FIELDS = "temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m,precipitation";

/** Hourly data from Open-Meteo, fetched on this device: free hosting shares one server IP, which Open-Meteo rate-limits. */
async function openMeteo(api: string, lat: number, lon: number, fields: string): Promise<unknown> {
  const url = `https://${api}?latitude=${lat}&longitude=${lon}&hourly=${fields}&past_days=3&forecast_days=2&timezone=GMT`;
  const resp = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!resp.ok) throw new Error(`Open-Meteo ${resp.status}`);
  return (await resp.json()).hourly;
}

let metaPromise: Promise<Meta> | null = null;
/** /meta changes only when the server restarts: fetch it once per page load and share the answer. */
function meta(): Promise<Meta> {
  metaPromise ??= request<Meta>("/meta").catch((e) => { metaPromise = null; throw e; });
  return metaPromise;
}

const FORECAST_KEY = "forecast:";
const FORECAST_MAX_AGE_MS = 3 * 60 * 60 * 1000;

/** The last forecast this device received (under 3 h old), shown instantly while a fresh one loads. */
export function cachedForecast(lang: Lang): Forecast | null {
  try {
    const saved = JSON.parse(localStorage.getItem(FORECAST_KEY + lang) ?? "null") as { at: number; f: Forecast } | null;
    return saved && Date.now() - saved.at < FORECAST_MAX_AGE_MS ? saved.f : null;
  } catch {
    return null;
  }
}

const inflight = new Map<Lang, Promise<Forecast>>();
/** One forecast request per language at a time (Home and Map share it), saved for the next visit. */
function forecast(lang: Lang): Promise<Forecast> {
  let p = inflight.get(lang);
  if (!p) {
    p = fetchForecast(lang)
      .then((f) => { localStorage.setItem(FORECAST_KEY + lang, JSON.stringify({ at: Date.now(), f })); return f; })
      .finally(() => inflight.delete(lang));
    inflight.set(lang, p);
  }
  return p;
}

/** Forecast using weather and PM2.5 fetched on this device; if that fails, let the server fetch the weather itself. */
async function fetchForecast(lang: Lang): Promise<Forecast> {
  try {
    const { location } = await meta();
    const [weather, air] = await Promise.all([
      openMeteo("api.open-meteo.com/v1/forecast", location.lat, location.lon, WEATHER_FIELDS),
      openMeteo("air-quality-api.open-meteo.com/v1/air-quality", location.lat, location.lon, "pm2_5"),
    ]);
    return await request<Forecast>("/forecast", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lat: location.lat, lon: location.lon, lang, weather, air }),
    });
  } catch {
    return request<Forecast>(`/forecast?lang=${lang}`);
  }
}

export const api = {
  forecast,
  meta,
  brief: (lang: Lang, facts: Facts) => request<Brief>("/ai/brief", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lang, facts }),
  }),
  ask: (lang: Lang, question: string, facts: Facts | null, history: ChatTurn[]) => request<AskReply>("/ai/ask", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ lang, question, facts, history: history.slice(-6) }),
  }),
  leaderboard: (scope: "users" | "institutions") => request<LeaderRow[]>(`/leaderboard?scope=${scope}`),
  hotspots: () => request<Hotspot[]>("/hotspots"),
  submitAction,
  myActions: (userId: number) => request<MyAction[]>(`/users/${userId}/actions`),
  stats: () => request<Stats>("/stats"),
  explainEnv: (lang: Lang, facts: EnvFacts) => request<EnvExplain>("/ai/explain-env", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lang, facts }),
  }),
  digest: (lang: Lang) => request<Digest>(`/ai/digest?lang=${lang}`),
  adminLogin: (token: string) => admin<{ ok: boolean }>("/login", { token }),
  adminLogout: () => admin<{ ok: boolean }>("/logout", {}),
  assist: (id: number) => admin<ReviewAdvice>(`/review/${id}/assist`, {}),
  reviewQueue: () => admin<ReviewItem[]>("/review"),
  review: (id: number, decision: "approve" | "reject", reviewer: string) =>
    admin<{ id: number; status: string; points: number }>(`/review/${id}`, { decision, reviewer }),
};

/** Solve the server's bot check (a short proof of work), then upload the action. */
async function submitAction(form: FormData): Promise<ActionResult> {
  const puzzle = await request<{ challenge: string; bits: number; required: boolean }>("/challenge");
  if (puzzle.required) {
    form.set("pow_challenge", puzzle.challenge);
    form.set("pow_nonce", await solvePow(puzzle.challenge, puzzle.bits));
  }
  return request<ActionResult>("/actions", { method: "POST", body: form });
}

/** Public open-data download links (GeoJSON / CSV of hotspots). */
export const openDataUrl = (file: "hotspots.geojson" | "hotspots.csv") => `${apiUrl()}/open-data/${file}`;

/** Full URL for a backend upload path like /uploads/x.jpg. */
export const uploadUrl = (path: string) => apiUrl() + path;

/** The forecast numbers the AI features are grounded on. */
export const factsOf = (f: Forecast): Facts => ({ pm25_now: f.pm25_now, pm25_tomorrow: f.pm25_tomorrow, reason: f.reason });
