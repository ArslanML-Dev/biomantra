# API

The server is FastAPI, so it describes itself: every field is at [biomantra-api.onrender.com/docs](https://biomantra-api.onrender.com/docs), or http://localhost:8000/docs on a laptop. The free server may take about 30 seconds to wake.

Signing in sets a cookie. Staff pages need an account with the staff or admin role, or the owner's `X-Admin-Token`. Everything is JSON except photos and `POST /actions`, which is a form with a file.

## Air

| Address | What it does |
|:--|:--|
| `GET /forecast` | Tomorrow's PM2.5, its category, the reason and a tip, from weather the server fetched |
| `POST /forecast` | The same, from weather the phone fetched. The website uses this one ([why](DEPLOY.md)) |
| `POST /ai/brief` | A short brief for the day, written from the forecast |
| `POST /ai/explain-env` | All pollutants, UV and heat in plain words |
| `POST /ai/ask` | Answers a question about the air or the app, in 12 languages |
| `POST /ai/plain` | A hard line from an expert, the news or a warning, in plain words with things to do |
| `POST /ai/hear` | Writes down a short WAV recording, for browsers without speech to text |
| `GET /lang/{lang}` | The site's words in one of ten more languages; starts translating what is missing |

The `/ai` addresses use Gemini, and fall back to fixed text or rules when it isn't available.

## Photos, points and the map

| Address | What it does | For |
|:--|:--|:--|
| `GET /challenge` | A small puzzle the app solves before each upload, to slow down bots | Anyone |
| `POST /actions` | Checks a photo and stores the result: approved, waiting for a person, or rejected | Signed in |
| `GET /me/actions` | Your own photos, with the reasons and points | Signed in |
| `GET /uploads/{name}` | One photo. Public once approved, otherwise only through a link that expires | Anyone |
| `GET /leaderboard` | People or departments, with weekly goals | Anyone |
| `GET /hotspots` | Reported places, open and cleaned | Anyone |
| `POST /reports/{id}/mark` | Adds or takes back your mark on a report | Signed in |
| `POST /drives/{id}/join` | Says you are coming to a clean-up day | Signed in |
| `GET /me/marks`, `GET /me/updates` | What you marked and joined, and news on reports you follow | Signed in |

## Open data

| Address | What it does |
|:--|:--|
| `GET /open-data/hotspots.geojson` | Reported places for any map tool |
| `GET /open-data/hotspots.csv` | The same for a spreadsheet |
| `GET /stats` | Checked actions, places cleaned and how long it took |
| `GET /ai/digest` | The week in a paragraph, written from those numbers |
| `GET /meta` | States and groups people can join, the model's test results, and the realistic tests of the forecast and the photo check |

## Accounts

`POST /auth/register`, `/auth/login`, `/auth/recover` and `/auth/logout`. Then `GET /me`, `GET /me/sessions`, `POST /me/sessions/end` and `POST /me/delete`. Two-factor login is `GET /me/2fa`, and `POST /me/2fa/start`, `/confirm` and `/off`.

## Staff

| Address | What it does | For |
|:--|:--|:--|
| `GET /admin/review` | Photos waiting for a person | Staff |
| `POST /admin/review/{id}` | Approves or rejects one | Staff |
| `POST /admin/review/{id}/assist` | A second opinion from Gemini on one photo. A person still decides | Staff |
| `GET /admin/reports`, `POST /admin/reports/{id}` | Reports, and moving one along: assigned, fixed, reopened | Staff |
| `POST /admin/reports/{id}/drive` | Plans, moves or calls off a clean-up day | Staff |
| `GET /admin/people`, `POST /admin/people/{id}` | Roles, one-time reset codes and lost two-factor logins | Admin |
| `GET /admin/log` | The audit log, and whether anyone has changed it | Admin |
| `GET /admin/system` | Response times, the cache and outside services that are failing | Admin |
| `POST /admin/login`, `POST /admin/logout`, `GET /admin/whoami` | The owner's own sign-in | Owner |

`GET /health` says the server is awake, whether reports are stored permanently and how old the newest backup is.

The routes are in [`main.py`](../backend/app/main.py), [`accounts.py`](../backend/app/accounts.py), [`community.py`](../backend/app/community.py), [`staff.py`](../backend/app/staff.py) and [`twofactor_api.py`](../backend/app/twofactor_api.py).
