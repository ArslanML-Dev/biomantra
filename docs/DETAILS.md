# Bio Mantra in detail

Every feature, model number and command. The short version is the [README](../README.md).

## Why air, why here

- **1.67 million deaths** in India in 2019 were attributable to air pollution, **17.8% of all deaths** in the country that year. ([India State-Level Disease Burden Initiative, *The Lancet Planetary Health*, 2021](https://doi.org/10.1016/S2542-5196(20)30298-9))
- The same study put the economic loss from these deaths and illness at **US$36.8 billion, 1.36% of India's GDP**.

## Problems it works on, and the papers behind them

| Problem | What the paper found | What answers it here |
|---|---|---|
| Heat and dust together | Two-day heatwaves: about 15% more daily deaths in 10 Indian cities ([2024](https://pmc.ncbi.nlm.nih.gov/articles/PMC11790314/)). Heat was linked to more deaths when PM2.5 was high, in 620 cities outside India ([2023](https://pmc.ncbi.nlm.nih.gov/articles/PMC10702017/)) | Every "best time" leaves out dangerous heat first, then picks the cleanest air. Heat stroke steps in Help |
| Burning waste | India and China together: about half of the world's particle pollution from burning household waste, by one model ([2022](https://pmc.ncbi.nlm.nih.gov/articles/PMC8748894/)) | Report smoke with one photo, followed until it is solved |
| Unsafe tap water | 565 reported cholera outbreaks in India, 2011 to 2020; dirty drinking water is one cause ([2022](https://pmc.ncbi.nlm.nih.gov/articles/PMC9099871/)) | Report the tap, leak or sewer. Steps to make water safe in Help |
| Storms and extreme weather | 55,456 reported lightning deaths in India, 2000 to 2022, in a study reported by [Business Standard](https://www.business-standard.com/india-news/central-and-eastern-india-account-for-77-of-lightning-deaths-new-study-126120101215_1.html) | Week ahead: storms, heavy rain, heat, wind and cold for 7 days anywhere in India. Lightning and flood steps in Help |
| Water shortage and coal power | No paper: this is the part one home can act on | Your roof: the rainwater and solar electricity it could give in a year, from five years of local weather |
| Blocked drains and cut trees | No paper | Report either with one photo; a person checks it |
| Reports that go nowhere | 160 waterways in China: water improved when findings went to the government, with no measurable change from posters ([2021](https://pmc.ncbi.nlm.nih.gov/articles/PMC8307295/)) | "Send to the city office" on every open report |

These studies explain the choice of problems. They do not measure Bio Mantra itself.

## The whole thing on one page

```mermaid
flowchart LR
    phone["Android app<br/>React + Capacitor"]:::client
    web["Website<br/>same React build"]:::client
    api(("FastAPI")):::api
    fc["forecast.py<br/>LightGBM + SHAP<br/>EN / HI tip"]:::ml
    vf["verify.py<br/>clock · inside India<br/>pHash · YOLOv8n"]:::ml
    sc["scoring.py<br/>points · goals<br/>leaderboard · hotspots"]:::ml
    db[("Postgres: reports + photos")]:::store
    om["Open-Meteo<br/>air quality + weather"]:::ext

    phone --> api
    web --> api
    api --> fc & vf & sc
    fc --> om
    vf --> db
    sc --> db

    classDef client fill:#e7f5ec,stroke:#2f7d4f,color:#123a24
    classDef api fill:#123a24,stroke:#123a24,color:#ffffff
    classDef ml fill:#fff4d6,stroke:#b8860b,color:#3d2c00
    classDef store fill:#e8eef7,stroke:#3b5b8c,color:#14213d
    classDef ext fill:#f3f3f3,stroke:#888,color:#333
```

## How a photo earns points

Points are only worth something if they are hard to fake, so this was the part I spent the most time on. A photo goes through four checks in a fixed order (`create_action` in [`backend/app/main.py`](../backend/app/main.py), checks in [`backend/app/verify.py`](../backend/app/verify.py)). The three cheap checks run first, and YOLO only runs if all of them pass, so it never wastes time on a photo that was already going to fail.

```mermaid
flowchart TD
    snap(["Live camera photo + GPS"]):::start --> clock{"Server clock agrees<br/>with the photo time?"}
    clock -- no --> rej
    clock -- yes --> geo{"Inside<br/>India?"}
    geo -- no --> rej
    geo -- yes --> dup{"Perceptual hash far from<br/>every earlier photo?<br/>(distance > 6)"}
    dup -- "no, it's a reuse" --> rej
    dup -- yes --> yolo["YOLOv8n looks at it"]:::ml
    yolo --> conf{"Confidence"}
    conf -- "≥ 0.60" --> ok(["Approved: points"]):::ok
    conf -- "0.30 to 0.60" --> rev(["Admin review queue"]):::rev
    conf -- "< 0.30" --> rej(["Rejected"]):::bad

    classDef start fill:#123a24,stroke:#123a24,color:#ffffff
    classDef ml fill:#fff4d6,stroke:#b8860b,color:#3d2c00
    classDef ok fill:#d9f2e1,stroke:#2f7d4f,color:#123a24
    classDef rev fill:#fff1c2,stroke:#b8860b,color:#3d2c00
    classDef bad fill:#fbe0dc,stroke:#b23a2a,color:#4a120a
```

The middle band matters. YOLOv8n is a COCO model with no "sapling" class, so a real plant often scores around 0.4. Rather than reject honest people, those go to a human. A verified dumping report also opens a **hotspot** on the map, and it stays there until an approved clean-up (a before and an after photo, through the same gate) within 150 m closes it.

## How the forecast is made

```mermaid
flowchart LR
    hist["Hourly PM2.5 history<br/>+ past weather"]:::data --> feat["Features<br/>lags · rolling means<br/>hour · weekday"]:::step
    fut["Next-24 h weather<br/>Open-Meteo forecast"]:::data --> feat
    feat --> lgbm["LightGBM<br/>mean PM2.5, next 24 h"]:::ml
    lgbm --> band["CPCB category<br/>Good … Severe"]:::step
    lgbm --> shap["SHAP: biggest push<br/>→ one-line reason"]:::ml
    band --> tip["EN / HI tip<br/>awareness, not<br/>medical advice"]:::out
    shap --> tip

    classDef data fill:#e8eef7,stroke:#3b5b8c,color:#14213d
    classDef step fill:#ffffff,stroke:#2f7d4f,color:#123a24
    classDef ml fill:#fff4d6,stroke:#b8860b,color:#3d2c00
    classDef out fill:#123a24,stroke:#123a24,color:#ffffff
```

The target is the **mean PM2.5 over the next 24 hours**, because CPCB bands are defined on 24-hour averages. The answer is cached for 30 minutes so a classroom opening the app at once doesn't hammer the API.

## Built for everyday use

A forecast number on its own doesn't change anyone's day. These features turn it into decisions and close the loop on dumping:

| Feature | What it gives you | Where |
|---|---|---|
| **Pictures and voice** | The main jobs without reading: hear the air now and when to go out, report a problem by photo, see what one deed adds up to, the days ahead, and first steps in an emergency with a call button. The Hindi voice is recorded; other languages use the phone's own voice. A person picks a picture as their sign and the account stays on that phone. | `/easy`, `pages/Easy.tsx`, `easy/`, voice made by `scripts/voice/` |
| **Whole environment, anywhere** | The Air tab shows all six CPCB pollutants (PM2.5, PM10, NO₂, O₃, SO₂, CO) with sub-indices and the National AQI, the main pollutant and what causes it, plus UV index and heat stress. It works for any place in India or your own GPS location and is fetched on the device from Open-Meteo. | `frontend/src/environment.ts`, `pages/Environment.tsx` |
| **Explain my air (AI)** | Gemini turns those numbers into 2-3 plain sentences and 3 things to do today, including an eco-action aimed at the main pollutant. Offline, rules do the same. | `POST /ai/explain-env`, `genai.explain_env` |
| **Best time to be outside** | Hour-by-hour PM2.5 for the next 36 h (Open-Meteo's CAMS forecast, clearly labelled as not our model) with the cleanest 2-hour window between 6 am and 10 pm IST, for a run, a walk or the commute. | `forecast.py` `outlook`, `best_window`; `components/OutlookCard.tsx` |
| **Advice for *you*** | Pick Everyone, Asthma/sensitive, Runner/sports or With kids/elders, and the tip changes to fit tomorrow's CPCB category, in English or Hindi. It's saved on the device, and it's awareness, not medical advice. | `components/OutlookCard.tsx` |
| **My submissions** | Every action you sent with its photo, status, points and the server's reasons, so a rejection is never a mystery. | `GET /me/actions`, `components/MyActions.tsx` |
| **Civic report** | Each open hotspot has a "Send civic report" button that shares a ready-to-forward message: date, days open, an OpenStreetMap link and the photo. | `pages/MapPage.tsx` |
| **Open data** | Verified hotspots as GeoJSON and CSV (CC BY 4.0) for city offices, NGOs and researchers. | `GET /open-data/hotspots.geojson`, `.csv` |
| **AI second opinion for reviewers** | In the admin queue, one tap sends the photo (and the before photo) to Gemini vision, which suggests approve or reject with a reason and red flags such as "photo of a screen". Without a key, rule-based advice comes from the detector output. | `POST /admin/review/{id}/assist`, `genai.review_assist` |
| **Weekly campus digest** | Gemini writes a 3-line weekly summary from the impact numbers (cached per day, template offline), shown on the Leaderboard. | `GET /ai/digest`, `genai.weekly_digest` |
| **Plan my day** | Slide a walk, run or game through the next 24 hours and see how much PM2.5 you would breathe in, or move everything to the cleanest times. | `frontend/src/plan.ts`, `pages/Plan.tsx` |
| **Any place in India** | The search bar on Today takes any village, town or city, or your own location, and the whole site follows it. Tomorrow's number is our LightGBM model within 40 km of Greater Noida and the CAMS forecast everywhere else, and the page says which. Points are counted by state. | `frontend/src/places.ts` |
| **Experts, in plain words** | Eight findings from the WHO, the IMD, government reports and studies: what they say, what it means, what one person can do, and the source. A box does the same for any line someone pastes, written by Gemini and marked as such. | `/learn`, `pages/Learn.tsx`, `POST /ai/plain` |
| **Reports people share** | "I see it too", follow, updates, "dirty again", and clean-up days anyone can join. Nearby reports are shown before a new one is sent. | `backend/app/community.py` |
| **Staff priorities** | Late and most reported spots first, and a walking round through them. | `pages/Admin.tsx` |
| **Campus impact** | Verified actions, hotspots cleaned out of reported, median hours to clean, and people active this week. | `GET /stats`, top of the Leaderboard |

## Scaling and abuse protection

No paid services and no extra API keys. Read traffic is cached (30 min upstream cache per ~1 km cell, 30 s `Cache-Control` on public lists), reports and photos are kept in Postgres (SQLite for local demos), and the cheap checks run before YOLO. Uploads are protected by per-IP and per-user rate limits plus a **proof-of-work bot check**: a signed, single-use SHA-256 puzzle that took a median of 153 ms to solve in Node 22 on the dev container. Five wrong admin tokens lock that IP out for 15 minutes, and every API response carries security headers. What breaks first and the next step for each part are in **[docs/SYSTEM_DESIGN.md](SYSTEM_DESIGN.md)**.

## Model results

Real test-set numbers from [`backend/models/metrics.json`](../backend/models/metrics.json). 37,008 hourly rows, split 70/15/15 in time order. Test period: 2026-03-08 → 2026-10-25.

```mermaid
xychart-beta
    title "Mean absolute error on the test set (µg/m³, lower is better)"
    x-axis ["Persistence", "Linear regression", "LightGBM (used)"]
    y-axis "MAE" 0 --> 30
    bar [24.33, 19.53, 18.07]
```

| Model | MAE | RMSE | R² | Category acc. | Macro-F1 | Recall Poor+ |
|---|---|---|---|---|---|---|
| Persistence | 24.33 | 35.99 | 0.404 | 0.486 | 0.441 | 0.755 |
| Linear regression | 19.53 | 28.79 | 0.619 | 0.583 | 0.491 | 0.728 |
| **LightGBM (used)** | **18.07** | **26.30** | **0.682** | 0.559 | 0.478 | **0.771** |

I picked LightGBM for the lowest error and the best recall on Poor-or-worse days, which are the days a warning actually matters. Linear regression is slightly better at the exact category, and I'd rather say that than hide it.

My first model (PM2.5 at t+24 h, past features only) had MAE 30.02 and only tied linear regression. Adding next-24 h weather is what moved it. The full old-vs-new comparison and its caveats are in [docs/evidence/model_experiments.md](evidence/model_experiments.md). This test used the actual weather, one rival rule and CAMS as the truth. The realistic test, with past weather forecasts, ground stations, seasons and 12 cities, gives an error of 19.4 against CAMS in the same period and 38.4 against the ground station: [docs/EVALUATION.md](EVALUATION.md).

## Where to find things

| If you want to see… | Open |
|---|---|
| The API ([every address](API.md)) | [`backend/app/main.py`](../backend/app/main.py) |
| Forecast, SHAP reason and EN/HI tips | [`backend/app/forecast.py`](../backend/app/forecast.py) |
| Anti-fraud gate and YOLO check | [`backend/app/verify.py`](../backend/app/verify.py) |
| Rate limits, proof-of-work bot check, admin lockout | [`backend/app/security.py`](../backend/app/security.py) |
| Points, weekly goals, leaderboard, hotspots, impact stats | [`backend/app/scoring.py`](../backend/app/scoring.py) |
| Tables and seed data | [`backend/app/db.py`](../backend/app/db.py) |
| Model training and comparison | [`backend/scripts/train_forecast.py`](../backend/scripts/train_forecast.py) (all scripts: [`backend/scripts/`](../backend/scripts)) |
| Trained model and its metrics | [`backend/models/`](../backend/models) |
| Tests | [`backend/tests/`](../backend/tests): dataset, forecast, verify, scoring, API |
| App screens | [`frontend/src/pages/`](../frontend/src/pages): Home, Plan, Go, Near, Help, Act, Reports, Environment, Leaderboard, Admin, About, Settings |
| API client and English/Hindi strings | [`frontend/src/api.ts`](../frontend/src/api.ts), [`frontend/src/i18n.ts`](../frontend/src/i18n.ts) |
| Plots, metrics and test tables | [`docs/evidence/`](evidence) |

```
backend/
  app/          FastAPI app: forecast, verification, scoring, database
  scripts/      data download → dataset → EDA → training, plus manual checks
  models/       trained LightGBM, feature list, metrics, YOLOv8n (ONNX)
  tests/        pytest
frontend/
  src/pages/    one file per screen
  android/      Capacitor Android project
docs/           README.md lists every page: design, API, running it, evidence, history
render.yaml     backend deploy (Render)
start_demo.ps1  starts backend + website on a laptop for a phone on the same Wi-Fi
```

## Run it locally

**Quick demo on a Windows laptop + phone:** `powershell -ExecutionPolicy Bypass -File .\start_demo.ps1` (see [docs/DEMO.md](DEMO.md)). The app has a Settings page (⚙) for the server URL.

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
No laptop setup is needed for the online version: `.github/workflows/android.yml` builds it, and the newest file is at [releases/tag/android](https://github.com/ArslanML-Dev/biomantra/releases/tag/android).

Dev builds allow cleartext http to the laptop. For a build against an https backend, run `$env:CAP_RELEASE="1"` first.

### Deploy

Website on Vercel, backend on Render (Docker, `render.yaml`). How it is hosted, why the forecast is fetched from the browser, and how the free server is kept awake: [docs/DEPLOY.md](DEPLOY.md).

## Limitations
- **Modelled data:** PM2.5 comes from Open-Meteo/CAMS model output for a grid cell, not a ground station. From March to August it shows far more dust around Delhi than the stations measure ([by how much](EVALUATION.md#by-season)). History only starts in Aug 2022. No OpenWeather key was used.
- **COCO stand-in classes:** YOLOv8n (COCO) has no sapling or dustbin class. "potted plant" stands in for a sapling, and bottles/cups/bowls/cutlery stand in for litter. On 196 real photos the AI let through 4 to 14% of the real ones, and at most 15% of what it approved alone was right ([test](EVALUATION.md#the-photo-check)).
- **Fraud gate:** server time, an outline of India and a perceptual hash raise the bar but can't stop everything, e.g. a photo of a screen, or a faked GPS position.
- **Prototype scope:** accounts have no email or ID check, and the outline of India is a simple one, so places right at the border can be judged wrongly. The path to more users is in [docs/SYSTEM_DESIGN.md](SYSTEM_DESIGN.md).
- **Hourly outlook:** the 36-hour bars are Open-Meteo's CAMS model forecast, not our LightGBM model, which predicts only tomorrow's 24-hour mean.
- **Bot check:** proof of work makes mass uploads expensive; it doesn't stop one determined person (the rate limits and human review handle that).
- Health tips are **general awareness, not medical advice**.

## Credits and licences
- Data: [Open-Meteo](https://open-meteo.com) (CC BY 4.0), which includes Copernicus CAMS air-quality data. Map tiles © OpenStreetMap contributors (ODbL).
- Photos: Wikimedia Commons, each with its maker and licence on the [About page](https://biomantra.vercel.app/about) (`frontend/src/photos.ts`).
- [Ultralytics YOLOv8](https://github.com/ultralytics/ultralytics) (AGPL-3.0) with COCO-pretrained weights. Test image from [COCO](https://cocodataset.org) (CC BY 4.0).
- LightGBM (MIT), SHAP (MIT), FastAPI (MIT), React (MIT), Leaflet (BSD-2), Capacitor (MIT), imagehash (BSD-2).
- CPCB PM2.5 bands: Central Pollution Control Board, India (National AQI).
