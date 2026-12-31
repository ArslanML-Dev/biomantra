// Fetch helpers for the Bio Mantra backend (SPEC §9).
import { Capacitor } from "@capacitor/core";
import { solvePow } from "./pow";
import { spoken, type Tongue } from "./tongue";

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

const BUILT_IN = (import.meta.env.VITE_API_URL ?? "http://localhost:8000").replace(/\/$/, "");
/** The server address can be changed only when running the project on a laptop, or in an app built for one. */
export const canSetServer = import.meta.env.DEV || (Capacitor.isNativePlatform() && isPrivateAddress(BUILT_IN));

/** True if this saved/typed server address is ignored here: the public website never uses a LAN address. */
export const ignoredHere = (url: string): boolean =>
  location.hostname === DEPLOYED_SITE_HOST && isPrivateAddress(url);

/** Backend URL: the one saved in Settings (unless it is a LAN address on the public website),
 *  else (laptop dev website) same host on port 8000, else VITE_API_URL. */
export function apiUrl(): string {
  const saved = localStorage.getItem(SERVER_KEY);
  if (canSetServer && saved && !ignoredHere(saved)) return saved;
  if (import.meta.env.DEV && !Capacitor.isNativePlatform()) return `${location.protocol}//${location.hostname}:8000`;
  return BUILT_IN;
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
  reason: string; tip: string; disclaimer: string; model: { name: string; test_mae: number; cams_mae?: number; station_mae?: number };
  history?: { t: string; pm25: number }[];
  outlook?: { t: string; pm25: number }[]; // next 36 h, Open-Meteo CAMS (not our model)
  best_window?: { start: string; end: string; pm25: number; category: string } | null;
  outlook_source?: string;
};
export type Facts = { pm25_now: number; pm25_tomorrow: number; reason: string; place?: string };
export type Plain = { means: string; matters: string; do: string[] };
export type Brief = {
  headline: string; summary: string; actions: string[]; eco_challenge: string; disclaimer: string;
  source: "gemini" | "offline"; model: string | null; cached?: boolean;
};
export type ChatTurn = { role: "user" | "assistant"; text: string };
export type AskReply = { answer: string; source: "gemini" | "offline"; model: string | null };
export type Role = "member" | "staff" | "admin";
export type User = { id: number; name: string; username: string; role: Role; institution_id: number; institution: string; two_factor?: boolean };
/** What signing up, signing in or recovering answers; token only for the phone app. */
export type SignedIn = { user: User; token?: string; recovery_code?: string };
export type SignUpForm = { username: string; password: string; name: string; institution_id: number };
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
export type PhotoRates = { tp: number; fp: number; fn: number; tn: number; precision: number | null; recall: number | null };
export type PhotoClaim = { photos: number; true: number; approved_alone: PhotoRates; approved_or_sent_to_a_person: PhotoRates };
type SeasonScore = { days: number; mae: number; bias: number; category: number };
/** Results of the realistic tests in backend/evaluation. */
export type Checks = {
  cams_mae: number; station_mae: number;
  backtest: { start: string; end: string; rows: { name: string; cams: number; station: number }[] };
  seasons: { season: string; cams: SeasonScore; station: SeasonScore; simple_cams: number }[];
  labels: string[]; confusion_cams: number[][]; confusion_station: number[][];
  photos: { count: number; by_person: boolean; claims: Record<"sapling" | "segregated_bin" | "dumping_report", PhotoClaim> };
};
export type Meta = {
  checks?: Checks; // missing while the server is still on the version before
  institutions: { id: number; name: string }[]; model_metrics: Metrics;
  location: { lat: number; lon: number };
};
export type LeaderRow = {
  rank: number; id: number; name: string; points_total: number; points_week: number; goal: number; progress: number;
};
export type ActionType = "sapling" | "segregated_bin" | "cleanup" | "dumping_report";
/** What a report is about. */
export type ReportKind = "waste" | "smoke" | "water" | "drain" | "tree";
export type Hotspot = {
  kind?: ReportKind; // missing = waste, from a server before this was added
  id: number; lat: number; lon: number; created_at: string; open: boolean; cleaned_at: string | null; photo_url?: string | null;
  place: string | null; assigned_to: string | null; assigned_at: string | null; due_at: string | null;
  fixed_at: string | null; sent_at: string | null; proof_url: string | null; typed_place?: string | null; // typed_place: staff only
  seen: number; dirty_again: number; // people besides the sender who see it; people who say a clean spot is dirty again
  drive: Drive | null;
};
/** A clean-up day people can join. */
export type Drive = { id: number; starts_at: string; note: string | null; going: number };
export type MarkKind = "seen" | "dirty" | "follow";
export type MyMarks = { marks: Record<number, MarkKind[]>; drives: number[]; sent: number[] };
export type Update = {
  kind: "assign" | "fixed" | "reopen" | "clean" | "drive" | "drive_off" | "approved" | "rejected";
  report_id: number | null; place: string | null; note: string; at: string;
};
export type ReportStep = {
  step: "assign" | "fixed" | "reopen" | "rename" | "remove"; team?: string; days?: number; place?: string;
};
export type MyAction = {
  place: string | null; report_id: number | null; report_kind: ReportKind | null;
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
export type Device = { id: string; device: string; since: string | null; seen_at: string | null; here: boolean };
export type Log = { entries: { id: number; at: string; event: string; target: string; who: string }[]; broken_at: number | null };
export type SystemNumbers = {
  up_minutes: number; cache: "redis" | "memory"; resting: string[];
  routes: { name: string; count: number; p50: number; p95: number; errors: number }[];
};
export type Detection = { name: string; conf: number; box: number[] };
export type ActionResult = {
  id: number; status: "approved" | "needs_review" | "rejected"; confidence: number | null;
  points: number; reasons: string[]; detections: Detection[];
};
export type ReviewItem = {
  place: string | null; report_kind: ReportKind | null;
  id: number; user_name: string; action_type: string; confidence: number | null; server_time: string;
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

const PAUSES = [1000, 3000]; // ms before the second and third try
/** Wait longer after each failed try, a little different on every device so they do not all come back at once. */
const pause = (tries: number) => new Promise((done) => setTimeout(done, PAUSES[tries] * (0.75 + Math.random() / 2)));

/** Fetch; when only reading, try again after a dropped connection or a restarting server. */
async function fetchPatiently(url: string, init?: RequestInit): Promise<Response> {
  const once = () => fetch(url, { ...init, signal: AbortSignal.timeout(60000) });
  if (init?.method && init.method !== "GET") return once(); // sending twice could save something twice
  for (let tries = 0; ; tries++) {
    const last = tries === PAUSES.length;
    const resp = await once().catch((e: Error) => { if (last || e.name === "TimeoutError" || !navigator.onLine) throw e; return null; });
    if (resp && (last || ![502, 503, 504].includes(resp.status))) return resp;
    await pause(tries);
  }
}

const flying = new Map<string, Promise<unknown>>();
/** Fetch JSON from the API. Two parts of a page that read the same thing at the same time share one request. */
function request<T>(path: string, init?: RequestInit, base = apiUrl()): Promise<T> {
  if ((init?.method && init.method !== "GET") || path === "/challenge") return ask<T>(path, init, base); // each puzzle works once
  const key = base + path;
  const job = (flying.get(key) as Promise<T> | undefined) ?? ask<T>(path, init, base).finally(() => flying.delete(key));
  flying.set(key, job);
  return job;
}

/** One request; throws an ApiError with the server's message on failure. */
async function ask<T>(path: string, init: RequestInit | undefined, base: string): Promise<T> {
  let resp: Response;
  try {
    resp = await fetchPatiently(base + path, init);
  } catch {
    throw new Error("We can't reach the server. It sleeps when nobody is using it, so please try again in a minute.");
  }
  if (!resp.ok) throw new ApiError(errorText(await resp.text()), resp.status);
  return resp.json() as Promise<T>;
}

const TOKEN_KEY = "session"; // phone app only; the website uses a cookie that page scripts cannot read
const native = Capacitor.isNativePlatform();

/** Calls that need to know who you are. The website uses its own address (/api, see vercel.json and vite.config.ts),
 *  so the sign-in cookie is first-party; the phone app sends its token. */
function signed<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!native) return request<T>(path, init, "/api");
  const token = localStorage.getItem(TOKEN_KEY);
  return request<T>(path, token ? { ...init, headers: { ...init.headers, Authorization: `Bearer ${token}`, "X-App-Renew": "1" } } : init);
}

/** Send JSON as the signed-in person. */
const send = <T,>(path: string, body: unknown) => signed<T>(path, {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
});

/** Sign up, sign in or recover; the phone app keeps the token it gets. */
async function enter(path: string, body: object): Promise<SignedIn> {
  const answer = await send<SignedIn>(`/auth/${path}`, { ...body, client: native ? "app" : "web" });
  if (answer.token) localStorage.setItem(TOKEN_KEY, answer.token);
  return answer;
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

/** The website can go live a few minutes before the server does; until then the new fields are missing. */
const withCounts = (h: Hotspot): Hotspot => ({ ...h, seen: h.seen ?? 0, dirty_again: h.dirty_again ?? 0, drive: h.drive ?? null });

export const ACTIONS_PAGE = 12;
export const PEOPLE_PAGE = 50;

export const api = {
  forecast,
  meta,
  brief: (lang: Lang, facts: Facts) => request<Brief>("/ai/brief", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lang: spoken(lang), facts }),
  }),
  ask: (lang: Lang, question: string, facts: Facts | null, history: ChatTurn[]) => request<AskReply>("/ai/ask", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ lang: spoken(lang), question, facts, history: history.slice(-6) }),
  }),
  /** What a hard sentence from an expert means, in plain words. */
  plain: (lang: Lang, text: string) => request<Plain>("/ai/plain", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lang: spoken(lang), text }) }),
  leaderboard: (scope: "users" | "institutions") => request<LeaderRow[]>(`/leaderboard?scope=${scope}`),
  hotspots: () => request<Hotspot[]>("/hotspots").then((all) => all.map(withCounts)),
  submitAction,
  /** The phone app gets a new token once a day and has to keep it. */
  me: () => signed<{ user: User | null; token?: string }>("/me").then((r) => { if (native && r.token) localStorage.setItem(TOKEN_KEY, r.token); return r; }),
  devices: () => signed<Device[]>("/me/sessions"),
  endDevices: (id?: string) => send("/me/sessions/end", { id }),
  register: async (form: SignUpForm) => enter("register", { ...form, ...await botCheck() }),
  login: (username: string, password: string, second_code?: string) => enter("login", { username, password, second_code }),
  recover: (username: string, code: string, password: string, second_code?: string) => enter("recover", { username, code, password, second_code }),
  twoFactor: () => signed<{ on: boolean; codes_left: number }>("/me/2fa"),
  twoFactorStart: (password: string) => send<{ secret: string; uri: string }>("/me/2fa/start", { password }),
  twoFactorConfirm: (code: string) => send<{ backup_codes: string[] }>("/me/2fa/confirm", { code }),
  twoFactorOff: (password: string, code: string) => send("/me/2fa/off", { password, code }),
  logout: () => send("/auth/logout", {}).finally(() => localStorage.removeItem(TOKEN_KEY)),
  deleteAccount: (password: string) => send("/me/delete", { password }).then(() => localStorage.removeItem(TOKEN_KEY)),
  myMarks: () => signed<MyMarks>("/me/marks"),
  updates: () => signed<Update[]>("/me/updates"),
  mark: (id: number, kind: MarkKind, on: boolean) => send<{ seen: number; dirty: number; mine: MarkKind[] }>(`/reports/${id}/mark`, { kind, on }),
  joinDrive: (id: number, on: boolean) => send<{ going: number; joined: boolean }>(`/drives/${id}/join`, { on }),
  planDrive: (id: number, plan: { starts_at?: string; note?: string }) => send(`/admin/reports/${id}/drive`, plan),
  /** Newest first, a page at a time; before = the last id already shown. */
  myActions: (before?: number) => signed<MyAction[]>(`/me/actions?limit=${ACTIONS_PAGE}${before ? `&before=${before}` : ""}`),
  stats: () => request<Stats>("/stats"),
  explainEnv: (lang: Lang, facts: EnvFacts) => request<EnvExplain>("/ai/explain-env", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lang: spoken(lang), facts }),
  }),
  digest: (lang: Lang) => request<Digest>(`/ai/digest?lang=${spoken(lang)}`),
  words: (lang: Tongue) => request<{ ready: boolean; working: boolean; words: Record<string, string> }>(`/lang/${lang}`),
  hear: (lang: Lang, sound: Blob) => request<{ text: string }>(`/ai/hear?lang=${spoken(lang)}`, { method: "POST", headers: { "Content-Type": "audio/wav" }, body: sound }),
  adminLogin: (token: string) => send("/admin/login", { token }),
  adminLogout: () => send("/admin/logout", {}),
  whoami: () => signed<{ name: string; role: Role }>("/admin/whoami"),
  assist: (id: number) => send<ReviewAdvice>(`/admin/review/${id}/assist`, {}),
  reviewQueue: () => signed<ReviewItem[]>("/admin/review"),
  review: (id: number, decision: "approve" | "reject") => send(`/admin/review/${id}`, { decision }),
  staffReports: () => signed<Hotspot[]>("/admin/reports").then((all) => all.map(withCounts)),
  moveReport: (id: number, change: ReportStep) => send(`/admin/reports/${id}`, change),
  people: (q: string, after = "") => signed<User[]>(`/admin/people?${new URLSearchParams({ q, after, limit: String(PEOPLE_PAGE) })}`),
  log: (before?: number) => signed<Log>(`/admin/log${before ? `?before=${before}` : ""}`),
  system: () => signed<SystemNumbers>("/admin/system"),
  changePerson: (id: number, change: { role?: Role; new_code?: boolean; two_factor_off?: boolean }) =>
    send<{ recovery_code: string | null }>(`/admin/people/${id}`, change),
};

/** Solve the server's bot check: a short proof of work, so no picture puzzles and no outside service. */
async function botCheck(): Promise<{ pow_challenge?: string; pow_nonce?: string }> {
  const puzzle = await request<{ challenge: string; bits: number; required: boolean }>("/challenge");
  return puzzle.required ? { pow_challenge: puzzle.challenge, pow_nonce: await solvePow(puzzle.challenge, puzzle.bits) } : {};
}

/** Pass the bot check, then upload the photo. The form's send_key makes it safe to try again when the answer is lost. */
async function submitAction(form: FormData): Promise<ActionResult> {
  for (let tries = 0; ; tries++) {
    Object.entries(await botCheck()).forEach(([key, value]) => form.set(key, value));
    try {
      return await signed<ActionResult>("/actions", { method: "POST", body: form });
    } catch (e) {
      const lost = !(e instanceof ApiError) || [502, 504].includes(e.status);
      if (!lost || tries === PAUSES.length || !navigator.onLine) throw e;
      await pause(tries);
    }
  }
}

/** Public open-data download links (GeoJSON / CSV of hotspots). */
export const openDataUrl = (file: "hotspots.geojson" | "hotspots.csv") => `${apiUrl()}/open-data/${file}`;

/** Full URL for a photo path from the server; small gives the copy for lists. */
export const uploadUrl = (path: string, small = false) => apiUrl() + path + (small ? `${path.includes("?") ? "&" : "?"}small=1` : "");

/** The forecast numbers the AI features are grounded on. */
export const factsOf = (f: Forecast): Facts => ({ pm25_now: f.pm25_now, pm25_tomorrow: f.pm25_tomorrow, reason: f.reason });
