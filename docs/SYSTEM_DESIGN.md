# System design: from one town to all of India

This page says how Bio Mantra handles load and abuse today, where it would break first, and the next step for each part, while staying on free tiers. Numbers are measured where a number is given; everything else is a plan, labelled as one.

## Today (all of India, free tier)

```mermaid
flowchart LR
  P[Phone app / website] -->|static files| V[Vercel CDN]
  P -->|weather, from the device| OM[Open-Meteo]
  P -->|REST + JSON| R[FastAPI on Render free, 512 MB]
  R -->|PM2.5, cached 30 min per ~1 km cell| OM
  R --> DB[(Postgres: reports and photos)]
  R -. optional .-> G[Gemini]
```

| Concern | What the code does now | Where |
|---|---|---|
| Upstream API limits | Each phone fetches its own weather from Open-Meteo, so the server's shared IP isn't rate-limited. PM2.5 is cached 30 min per location rounded to ~1 km, so 1,000 students near campus cost one upstream call per 30 min. | `forecast.py` `fetch_air`, `location_key` |
| Upstream outage | The server's own last forecast is served marked "stale" for up to 6 h, then a clear 503. | `forecast.py` `server_forecast` |
| Read traffic | `/leaderboard`, `/hotspots`, `/stats` and `/open-data/*` send `Cache-Control: public, max-age=30`, so browsers and any CDN in front reuse them. | `main.py` `headers` middleware |
| Reports survive restarts | Reports, points and photos are in Postgres (a free Supabase project, used only as a database), in a schema of their own and through a role that can touch nothing else. A report and its photo are saved in one transaction. If the database is down, the forecast still works and reports answer `503`. Local demos use SQLite with the same queries. | `db.py` |
| Database connections | A pool of at most 4 connections (the role is limited to 12). A query is stopped after 15 s, a dropped connection is replaced, and no connection is held while YOLO looks at a photo. Every foreign key used in a join has an index. | `db.py`, `main.py` `create_action` |
| Website files | Vercel's CDN serves them. Files in `/assets/` have a hash in their name, so browsers keep them for a year; photos for a day; the page itself is always checked. A missing file answers `404`, and an open tab reloads once after an update. | `vercel.json`, `sw.js`, `main.tsx` |
| Cheap checks first | Rate limit, then the bot check, then time, inside India and duplicate hash. YOLO, the expensive step, runs only if all of them pass. | `main.py` `create_action` |
| Shared cache | Redis (free Render Key Value) keeps the public lists for 30 s, the last forecast for 6 h, rate limits and used puzzles, so they survive a restart and would work with several servers. A change empties the lists at once. If Redis is down, the app carries on with its own memory. | `store.py` |
| A crowd asking at once | One request per list or forecast does the work; the rest wait for its result (no cache stampede). | `store.py` `once` |
| Photo checks | At most 2 photos are opened and checked at a time. Others wait up to 25 s, then get `503` with `Retry-After`, so a burst cannot use up the 512 MB. | `main.py` `PHOTO_SLOTS` |
| A lost answer | The app sends a `send_key` with each photo. Repeating the send returns the first result instead of a duplicate. | `main.py` `earlier_result` |
| A failing outside service | All outgoing requests go through one place: listed hosts only, no redirects, time limits, and a circuit breaker that leaves a service alone for 60 s after 4 failures in a row. | `outbound.py` |
| Seeing what happens | One JSON log line per request (no address, name or query), p50 and p95 per page for admins at `/admin/system`, and OpenTelemetry traces if `OTEL_EXPORTER_OTLP_ENDPOINT` is set. | `observe.py` |
| Database changes | Numbered migrations, each applied once and remembered in `schema_migrations`. | `db.py` `MIGRATIONS` |
| Deploys | Render keeps the old version running until `/health` answers on the new one, and drops the new one if it never does. On shutdown, requests in progress get 25 s to finish. | `render.yaml`, `Dockerfile` |
| Ten more languages | Each sentence on the site is translated by Gemini once, checked (right letters, same numbers, same gaps) and kept in Postgres, then served from Redis and the CDN. A thousand readers cost the same as one. The list of sentences is made from the source code at build time, so nobody can send their own text through it. When Gemini is down, the page stays in English and the work goes on 5 minutes later. | `languages.py`, `frontend/scripts/words.mjs`, `frontend/src/tongue.ts` |
| Speech to text | The browser listens itself where it can, which costs nothing. Elsewhere at most 18 s of sound goes to Gemini, with a limit per address and one for everyone together. The sound is not kept. | `ear.ts`, `hear.py` |
| GenAI cost | Brief cached per forecast, offline templates without a key, per-IP limits on `/ai/*`. | `genai.py` |

## Abuse protection (no API keys needed)

| Threat | Defence | Limit |
|---|---|---|
| Upload spam from one device | Sliding-window rate limit per IP and per user | 200 uploads/IP/h (a campus shares one address), 12/user/h → `429` |
| Scripted bots | **Proof of work:** `GET /challenge` returns an HMAC-signed, 10-minute puzzle. The app must find a nonce so `sha256(challenge:nonce)` starts with 16 zero bits, and each puzzle works once. That's nothing for one person and expensive for a bot sending thousands. | Solving takes a median of **153 ms** (p90 333 ms) in Node 22 on the dev container, measured over 40 puzzles with `frontend/src/pow.ts`. A phone is slower but still well under the photo upload time. |
| Forged or replayed puzzles | The HMAC key never leaves the server, and used puzzles are remembered until they expire | |
| Guessing the admin token | Constant-time compare. After 5 wrong tokens from an IP, that IP is locked out for 15 min, even with the right token. 60 wrong tokens from all addresses together lock everyone out, because a forwarded address can be faked. | `staff.py` |
| Visitors finding or stealing admin access | `/admin` is linked only from the account page of staff, and the server checks the role on every request. The owner sign-in swaps the token for an 8-hour signed cookie (`HttpOnly`, `SameSite=Strict`, `Secure`), so page scripts never see it. Changing `ADMIN_TOKEN` signs everyone out, and a deployed server with the default token refuses admin. | `staff.py` |
| Stolen or guessed passwords | Argon2id hashes (19 MiB, 2 rounds) with a salt each; accounts from before are upgraded when they sign in; only hashes of session tokens and recovery codes are stored; 8 failures lock a username for 15 min; unknown names and wrong passwords get the same answer | `accounts.py` |
| A stolen password | Optional two factor login (TOTP, RFC 6238). Each code works once, wrong codes count towards the same lock, and the recovery code does not go around it. The key has to be readable to check codes, so it is encrypted with `DATA_KEY`, which is not in the database; backup codes are hashed. | `twofactor.py`, `keys.py` |
| A copied session token | Tokens are swapped once a day and the old one stops an hour later. The account page lists every signed-in device and can sign any of them out. | `accounts.py` |
| Another website sending changes | `SameSite=Strict` cookies, and changes marked by the browser as coming from another site are refused. | `security.py` `forged_request` |
| A stolen staff password | Staff pages also need two factor login on the account. | `staff.py` `require_staff` |
| Someone hiding what they did | Sign-ins, role changes, decisions and report steps go to an audit log. Each entry is signed together with the one before it, so a changed or removed entry shows on the staff page. | `audit.py` |
| Photos nobody approved | They open only through signed links that expire in 1 to 2 hours. | `keys.py` `photo_link` |
| Files that are not photos | The content must be JPEG, PNG or WebP; every photo is saved again as WebP, which drops hidden data such as the location in EXIF. | `main.py` `read_image` |
| Someone else reaching the database | The browser never talks to it. The tables are in a schema that is not on Supabase's public API, and row level security without policies hides every row from any role except the server's own. | `db.py` `lock_tables` |
| Someone acting as another person | The person comes from the session, never from the form. Roles are read from the database on every request, so removing staff access works at once. Staff cannot approve their own photos. | `accounts.py`, `staff.py` |
| Rude text on public pages | What a sender types about a place is shown only to staff; the public name is the one staff confirm | `scoring.py` `report_rows` |
| Faked photos | Server time vs phone time, inside India, perceptual-hash duplicate check, then YOLO and human review | `verify.py` |
| Decompression bombs / huge files | 15 MB and 30 MP caps before decoding | `main.py` `read_image` |
| Clickjacking, MIME sniffing | `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: no-referrer`, a strict CSP on API responses | `main.py` |
| Secrets | Only from environment variables; `ADMIN_TOKEN` is generated by Render. Nothing is logged. | `config.py`, `render.yaml` |

The app receives no webhooks, so there are none to verify.

Turn the bot check off for local experiments with `BOT_CHALLENGE=off`. Make it harder with `BOT_POW_BITS=18` (4× the work).

## Where it breaks first, and the next step

| Bottleneck | When | Next step (free tier where possible) |
|---|---|---|
| Photos stored in the database | The free plan holds 500 MB: roughly 2,000 WebP photos | Move photos to object storage (Supabase Storage or Cloudflare R2) and keep only the name in the database |
| Backups live in the same Supabase project, and the free project pauses after about a week without use | The whole project is lost, or a long break; the weekday keep-awake job also queries the database | Download the newest backup now and then ([BACKUPS.md](BACKUPS.md)); a paid plan when real campuses depend on it |
| YOLO on the request thread (512 MB RAM) | Bursts of uploads | Queue the AI step: save the action as `pending`, return at once, and have a worker run YOLO. The app already handles `needs_review`. |
| Our own forecast model covers one area (`LAT`/`LON` in config) | People elsewhere want it too; they get the CAMS forecast now | Train on several cities with the place as a feature, and use it in a city only where it beats CAMS and "same as today" on held-out months. |
| One review queue for the whole country | More photos than the reviewers can look at | A reviewer role for each state, with the queue split by the state of the photo. |
| Duplicate-photo check compares with every stored hash | Around 100k photos | Index hashes by prefix (multi-index hashing) or check only the same state and the last 90 days |

## Open data

Verified hotspots are published as `GET /open-data/hotspots.geojson` and `GET /open-data/hotspots.csv` (CC BY 4.0), so a city office, an NGO or a student researcher can load them into QGIS, Google My Maps or a spreadsheet. Each open hotspot on the map also has a "Send civic report" button. It builds a ready-to-forward message with the date, how many days the spot has been open, an OpenStreetMap link and the photo, which can go to the municipal body or into the Swachhata app.
