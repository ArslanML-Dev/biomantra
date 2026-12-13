# Bio Mantra

**Tomorrow's air quality for my campus, explained in one sentence, plus a way to do something about it.**

**Live:** https://biomantra.vercel.app (the free backend sleeps; the first visit can take about 30 s to wake it)

Bio Mantra forecasts **tomorrow's PM2.5 and CPCB air-quality category** for the campus area and explains the forecast in one plain English or Hindi sentence using SHAP. It also **rewards verified eco-actions**: a live phone photo has to pass an anti-fraud gate and a YOLOv8 check, unsure cases go to a human reviewer, and verified dumping reports become map hotspots until someone verifies a clean-up.

I built it as my B.Tech CSE (Data Science) mini project: one FastAPI backend, and one React codebase that serves both the website and the Android app (via Capacitor).

<p align="center">
  <img src="docs/assets/app-tour.png" width="760" alt="Bio Mantra on a phone: tomorrow's forecast with the reason, the Take action screen, and the institution leaderboard">
</p>

## Why I built it

Like most people in north India, I see the AQI number every winter but have no clear way to plan around it or do anything about it.

- **1.67 million deaths** in India in 2019 were attributable to air pollution, **17.8% of all deaths** in the country that year. ([India State-Level Disease Burden Initiative, *The Lancet Planetary Health*, 2021](https://doi.org/10.1016/S2542-5196(20)30298-9))
- The same study put the economic loss from these deaths and illness at **US$36.8 billion, 1.36% of India's GDP**.

## Architecture

```
 Android app (React+Capacitor) ─┐
                                ├──> FastAPI backend ──> SQLite (biomantra.db)
 Website (same React build) ────┘          │
                                           ├── forecast.py  LightGBM + SHAP reason, EN/HI tips, 30-min cache
                                           ├── verify.py    clock → geofence → pHash duplicate → YOLOv8n
                                           └── scoring.py   points, weekly goals, leaderboard, hotspots
 Data: Open-Meteo Air Quality (PM2.5) + Open-Meteo weather archive/forecast (no API key)
```

How a photo is checked, in order (`create_action` in `backend/app/main.py`, checks in `backend/app/verify.py`): the server's own clock must agree with the photo time, the GPS point must be inside the campus geofence, the perceptual hash must not match an earlier photo, and only then does YOLOv8n look at it. High confidence is approved, a middle band goes to the admin review queue, and the rest is rejected.

## Where to find things

| If you want to see… | Open |
|---|---|
| All API routes (`/forecast`, `/actions`, `/leaderboard`, `/hotspots`, `/admin/review`) | [`backend/app/main.py`](backend/app/main.py) |
| Forecast, SHAP reason and EN/HI tips | [`backend/app/forecast.py`](backend/app/forecast.py) |
| Anti-fraud gate and YOLO check | [`backend/app/verify.py`](backend/app/verify.py) |
| Points, weekly goals, leaderboard, hotspots | [`backend/app/scoring.py`](backend/app/scoring.py) |
| Tables and seed data | [`backend/app/db.py`](backend/app/db.py) |
| Model training and comparison | [`backend/scripts/train_forecast.py`](backend/scripts/train_forecast.py) (all scripts: [`backend/scripts/`](backend/scripts)) |
| Trained model and its metrics | [`backend/models/`](backend/models) |
| Tests | [`backend/tests/`](backend/tests): dataset, forecast, verify, scoring, API |
| App screens | [`frontend/src/pages/`](frontend/src/pages): Home, Act, Leaderboard, Map, Admin, About, Settings |
| API client and English/Hindi strings | [`frontend/src/api.ts`](frontend/src/api.ts), [`frontend/src/i18n.ts`](frontend/src/i18n.ts) |
| Plots, metrics and test tables | [`docs/evidence/`](docs/evidence) |

```
backend/
  app/          FastAPI app: forecast, verification, scoring, database
  scripts/      data download → dataset → EDA → training, plus manual checks
  models/       trained LightGBM, feature list, metrics, YOLOv8n (ONNX)
  tests/        pytest
frontend/
  src/pages/    one file per screen
  android/      Capacitor Android project
docs/           spec, task log, deploy notes, evidence, report pack
render.yaml     backend deploy (Render)
start_demo.ps1  starts backend + website on a laptop for a phone on the same Wi-Fi
```

## Run it locally

**Quick demo on a Windows laptop + phone:** `powershell -ExecutionPolicy Bypass -File .\start_demo.ps1` (see [docs/DEMO.md](docs/DEMO.md)). The app has a Settings page (⚙) for the server URL.

Requirements: Python 3.11, Node.js 20+, Git. For the APK you also need the Android SDK.

### Backend
```bash
cd backend
python -m venv .venv
.venv\Scripts\activate            # Windows
source .venv/bin/activate         # macOS/Linux
pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu   # CPU torch first
pip install -r requirements.txt
copy .env.example .env            # Windows   (cp .env.example .env on macOS/Linux), then edit values
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
pytest -q
```
Rebuild the data and model (optional; the trained model is committed):
```bash
python scripts/fetch_history.py --start 2021-01-01 --source openmeteo
python scripts/fetch_weather.py --start 2021-01-01
python scripts/make_dataset.py
python scripts/eda.py
python scripts/train_forecast.py
```
pandas/pyarrow/numpy/scikit-learn/numba are pinned to older versions on purpose: Windows Smart App Control blocked the newest wheels' DLLs.

### Frontend (website)
```bash
cd frontend
npm install
copy .env.example .env            # set VITE_API_URL=http://<laptop-LAN-IP>:8000
npm run dev -- --host             # open http://<laptop-LAN-IP>:5173 on laptop or phone
npm run build                     # production build in dist/
```

### Android app
```powershell
cd frontend
.\build_apk.ps1                   # npm run build + cap sync + gradle assembleDebug
# APK: frontend\android\app\build\outputs\apk\debug\app-debug.apk
```
Dev builds allow cleartext http to the laptop. For a build against an https backend, run `$env:CAP_RELEASE="1"` first.

### Deploy

Website on Vercel, backend on Render (Docker, `render.yaml`). How it is hosted, why the forecast is fetched from the browser, and how the free server is kept awake: [docs/DEPLOY.md](docs/DEPLOY.md).

## Model results

Real test-set numbers from [`backend/models/metrics.json`](backend/models/metrics.json).

Model used by `/forecast`: **LightGBM**. Target: mean PM2.5 over the next 24 h (CPCB bands use 24-h averages). Features: past PM2.5/weather plus next-24 h weather (the actual weather in training, the Open-Meteo forecast live). 37,008 hourly rows, split 70/15/15 in time order. Test period: 2026-03-08 → 2026-10-25.

| Model | MAE | RMSE | R² | Category acc. | Macro-F1 | Recall Poor+ |
|---|---|---|---|---|---|---|
| Persistence | 24.33 | 35.99 | 0.404 | 0.486 | 0.441 | 0.755 |
| Linear regression | 19.53 | 28.79 | 0.619 | 0.583 | 0.491 | 0.728 |
| **LightGBM (used)** | 18.07 | 26.30 | 0.682 | 0.559 | 0.478 | 0.771 |

The original model (PM2.5 at t+24 h, past features only) had LightGBM MAE 30.02, category accuracy 0.399 and Poor+ recall 0.681. It only tied linear regression. The full old-vs-new comparison and its caveats are in [docs/evidence/model_experiments.md](docs/evidence/model_experiments.md). Scores using next-24 h weather are optimistic, because training used the actual weather rather than a forecast. Plots are in `docs/evidence/` (old ones in `docs/evidence/model_v1/`).

## Limitations
- **Modelled data:** PM2.5 comes from Open-Meteo/CAMS model output for a grid cell, not a ground station. History only starts in Aug 2022. No OpenWeather key was used.
- **COCO stand-in classes:** YOLOv8n (COCO) has no sapling or dustbin class. "potted plant" stands in for a sapling, and bottles/cups/bowls/cutlery stand in for litter. Confidence is usually low (a clear plant scored 0.421), so many actions go to human review.
- **Fraud gate:** server time, geofence and a perceptual hash raise the bar but can't stop everything, e.g. a photo of a screen, or GPS spoofing that stays inside the geofence.
- **Prototype scope:** demo users with no passwords, SQLite, and a single campus location.
- Health tips are **general awareness, not medical advice**.

## Credits and licences
- Data: [Open-Meteo](https://open-meteo.com) (CC BY 4.0), which includes Copernicus CAMS air-quality data. Map tiles © OpenStreetMap contributors (ODbL).
- [Ultralytics YOLOv8](https://github.com/ultralytics/ultralytics) (AGPL-3.0) with COCO-pretrained weights. Test image from [COCO](https://cocodataset.org) (CC BY 4.0).
- LightGBM (MIT), SHAP (MIT), FastAPI (MIT), React (MIT), Leaflet (BSD-2), Capacitor (MIT), imagehash (BSD-2).
- CPCB PM2.5 bands: Central Pollution Control Board, India (National AQI).

## Author

Designed and built by [Arslan Khan](https://github.com/ArslanML-Dev).
