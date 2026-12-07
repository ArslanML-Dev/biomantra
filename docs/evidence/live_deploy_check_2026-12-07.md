# Live deployment check, 2026-12-07 (UTC)

Backend: https://biomantra-api.onrender.com (Render free, Docker, commit `533172b`).
Website: https://biomantra.vercel.app (Vercel production deployment `biomantra-qwl4ybqr7`, built with
`VITE_API_URL=https://biomantra-api.onrender.com`).

## What was wrong before
- The website itself worked (browser fetches the weather, then `POST /forecast`), but `GET /forecast` answered
  **503** because Open-Meteo answers the Render server's shared IP with **429 Too Many Requests**.
- A browser that still had the old laptop address saved (Settings → Server URL, e.g. `http://192.168.1.19:8000`)
  sent every request there, so the forecast never loaded on the public website.
- On a sleeping server the card only said "Loading…", with no hint and no way to retry.

## API checks (curl, server awake, 07:38 UTC)
| Request | Result | Time |
|---|---|---|
| `GET /health` | 200 `{"ok":true}` | 0.44 s |
| `GET /forecast?lang=en` | 503 `"The server could not get the weather from Open-Meteo right now and has no forecast of its own from the last 6 hours (429 …). Please try again in a few minutes."` | 2.49 s (includes the one retry) |
| `POST /forecast` (weather fetched by the client), `lang=en` | 200, `pm25_now` 58.0, `pm25_tomorrow` 82.6, "Moderately polluted", `stale: false` | 1.20 s |
| `POST /forecast`, `lang=hi` | 200, same numbers, Hindi reason, tip and disclaimer | 0.51 s |
| `GET /forecast` right after the two POSTs | still 503: a forecast made from client-sent weather is never served to anyone else | – |

## Saved LAN address on the public website (headless Chromium)
`localStorage.serverUrl = "http://192.168.1.19:8000"`, then reload and pick a user:
- every request went to `https://biomantra-api.onrender.com` (`/health`, `/meta`, `POST /forecast`), none to 192.168.1.19;
- Home showed **83 µg/m³ PM2.5**; the saved value was left unchanged (it is only ignored on biomantra.vercel.app).
  Screenshot: `screens/live_home_with_saved_lan_address_2026-12-07.png`.

## Cold start (one real measurement)
The server had been idle since 07:39:51; Render's internal health checks stopped at 07:54:55 (instance asleep).
Fresh browser, first visit at 07:58:42.98:

| Moment | Seconds after opening the page |
|---|---|
| Page shell from Vercel | 0.26 |
| First `/health` answer (server awake) | **22.2** |
| `/meta` answered | 23.2 |
| Open-Meteo weather in the browser | 23.8 |
| **Forecast on screen (83 µg/m³)** | **26.3** |

"Waking up the free server…" was shown while waiting. Render log of the same wake-up: request ≈ 07:58:43,
`Started server process` 07:58:59.4, `Application startup complete` 07:59:01.0, first request served 07:59:04.99,
`POST /forecast` 200 at 07:59:08.7. One sample only: plan for up to about a minute.

## Keep-awake
`.github/workflows/keep-awake.yml` pings `/health` every 10 minutes (minute 3, 13 … 53), Monday–Saturday,
09:00–21:00 IST (`timezone: Asia/Kolkata`). Estimate: ~12.1 h/day × ~26.1 days ≈ **315 h/month** of the
workspace's 750 free hours, leaving ≈435 h for mindstage-api. Manual run at 08:00 UTC: success, `{"ok":true}`.

## Tests
`pytest -q` in backend/: **44 passed** (4 new: retry after 429, own forecast served as stale, >6 h → clear 503,
POSTed forecast not served by GET). Frontend: `tsc -b && vite build` OK.
