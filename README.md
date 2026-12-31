<p align="center">
  <a href="https://biomantra.vercel.app"><img src="docs/assets/banner.jpg" width="100%" alt="Bio Mantra: level up where you live. The logo, a tree whose crown is the sun, in front of a big tree at sunset"></a>
</p>

<p align="center">
  <b><a href="https://biomantra.vercel.app">Open the app</a></b> &nbsp;·&nbsp;
  <a href="https://github.com/ArslanML-Dev/biomantra/releases/tag/android">Android app</a> &nbsp;·&nbsp;
  <a href="docs/DETAILS.md">Every feature</a> &nbsp;·&nbsp;
  <a href="docs/SYSTEM_DESIGN.md">System design</a> &nbsp;·&nbsp;
  <a href="docs/README.md">All docs</a> &nbsp;·&nbsp;
  <a href="CHANGELOG.md">Changelog</a>
</p>

Every winter in Lucknow the AQI number turns red, everyone posts a screenshot of it, and nothing else happens. I wanted two things the number doesn't give you: a reason I can read in one line, and something I can actually do about it.

Bio Mantra is about knowing the place you live in and caring for it together, because it pays you back: cleaner air to breathe, a cleaner street to walk on. Search any village, town or city in India and it shows the air now, the best hours to go out and tomorrow's PM2.5, in one plain sentence, in English, Hindi and ten more Indian languages (translated by AI, not yet checked by speakers). You can also ask by voice. It also gives points for real eco-actions, once the photo passes the checks. It is my B.Tech CSE (Data Science) mini project. The free server sleeps, so the first visit can take about 30 seconds.

<h3 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/headings/today-dark.svg">
    <img src="docs/assets/headings/today-light.svg" width="460" alt="The air, on a real place">
  </picture>
</h3>

<p align="center"><img src="docs/assets/phones.webp" width="100%" alt="Three screens on a phone: the place search over today's air, experts in plain words, and the community tree that gets a leaf for each checked action"></p>

- **[Experts, in plain words](https://biomantra.vercel.app/learn)** sits between climate scientists and everyone else. It takes what the WHO, the IMD and government reports say, tells you what it means and what one person can do, and links the source. Paste any hard line from the news and it explains that too.
- **[Pictures and voice](https://biomantra.vercel.app/easy)** is the same Bio Mantra for someone who can't read: big photos, a Hindi voice that says each one, a photo report signed with a mango or a kite instead of a password, and what one good deed adds up to when 1,000 people do it.
- **Today** opens on a big tree, with haze drawn from the PM2.5 of the hour you choose. Play the next 24 hours and watch it change.
- **Go out** takes a plan such as *cricket at 5 with kids* and answers with the air at that time, and a cleaner hour if there is one.
- **Report** smoke, dumped waste or bad water with one photo. It stays on the map until someone proves it is solved.
- **Community** is one shared tree. Every checked action adds a leaf.
- **Help** has the steps for heat stroke, lightning, floods and unsafe water.

<p align="center"><img src="docs/assets/easy.webp" width="100%" alt="The picture view on a phone: the air of the hour with photos to choose from, five things to report, what a hundred farmers save by not burning straw, and first help in an emergency"></p>

<h3 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/headings/points-dark.svg">
    <img src="docs/assets/headings/points-light.svg" width="460" alt="How a photo earns points">
  </picture>
</h3>

```mermaid
flowchart LR
    P["Live photo<br/>and GPS"] --> C["Clock, inside India,<br/>duplicate check"]
    C -- fails --> X["Rejected"]
    C -- passes --> Y["YOLOv8"]
    Y -- "0.60 or more" --> A["Points"]
    Y -- "0.30 to 0.60" --> H["A person decides"]
    Y -- "under 0.30" --> X
```

Points are only worth something if they are hard to fake. The cheap checks run first, so YOLO never spends time on a photo that was going to fail. The middle band goes to a person because YOLOv8n has no "sapling" class, and a real plant often scores around 0.4. [`verify.py`](backend/app/verify.py)

The AI step is the weak part. On 196 real photos it let through only 2 of 50 pictures of real waste, and most of what it approved alone was wrong, such as a set dinner table. [The test](docs/EVALUATION.md#the-photo-check)

<h3 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/headings/forecast-dark.svg">
    <img src="docs/assets/headings/forecast-light.svg" width="460" alt="How good is the forecast">
  </picture>
</h3>

One forecast a day for two years, each made only from what was known that morning:

| Way to guess tomorrow | Off from CAMS (µg/m³) | Off from the ground station |
|:--|--:|--:|
| Same as now | 25.6 | 49.5 |
| Same as the last 24 hours | 21.4 | 48.1 |
| Linear regression | 18.8 | 43.8 |
| **LightGBM (used)** | **18.6** | **40.0** |

It beats the simple rules, but the ground station disagrees with all of them. The model learned from CAMS, an air model that shows far more dust here from March to August than the station in Knowledge Park III measures. CAMS's own forecast was closer to CAMS than mine on the 91 days I could compare (13.5 against 16.3).

An earlier version of this page said 18.07. That test used the weather that really came; with the weather forecast of the day it is 19.4. [Seasons, 12 cities, confusion matrix and method](docs/EVALUATION.md)

<h3 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/headings/did-not-work-dark.svg">
    <img src="docs/assets/headings/did-not-work-light.svg" width="460" alt="What didn't work">
  </picture>
</h3>

- **Predicting one hour, a day ahead.** My first model had an error of 30.02 and only tied linear regression. Predicting the average of the next 24 hours, which is how CPCB defines its bands, helped most.
- **Leaving out tomorrow's weather.** Adding it took LightGBM from 19.75 to 18.07. It did nothing for linear regression. [All 12 runs](docs/evidence/model_experiments.md) With real weather forecasts over two years, that gain disappears.
- **Everyday objects as stand-ins for waste.** The photo AI looks for bottles, cups and cutlery. Real dumps are mostly bags, paper and rubble, which it can't see.

<h3 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/headings/run-it-dark.svg">
    <img src="docs/assets/headings/run-it-light.svg" width="460" alt="Run it">
  </picture>
</h3>

```bash
cd backend
python -m venv .venv && source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu
pip install -r requirements.txt && cp .env.example .env
uvicorn app.main:app --reload --port 8000

cd ../frontend && npm install && cp .env.example .env  # set VITE_API_URL
npm run dev -- --host
```

LightGBM, SHAP, YOLOv8, FastAPI, Postgres, and React with Capacitor for Android. [Full setup and the APK](docs/DETAILS.md#run-it-locally), and a [code map](docs/DETAILS.md#where-to-find-things).

<details>
<summary>What is in each folder</summary>

| Folder | What is in it |
|:--|:--|
| [`backend/app/`](backend/app) | The forecast, photo checks, points, accounts and staff pages |
| [`backend/scripts/`](backend/scripts) | From raw data to the trained model |
| [`backend/models/`](backend/models) | The trained model and its metrics |
| [`backend/tests/`](backend/tests) | Tests, run on SQLite and on Postgres |
| [`frontend/src/`](frontend/src) | The website, which is also the app |
| [`frontend/android/`](frontend/android) | The Android project |
| [`supabase/`](supabase) | The nightly backup |
| [`docs/`](docs/README.md) | How it works, how to run it, and the evidence |

</details>

<h3 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/headings/limits-dark.svg">
    <img src="docs/assets/headings/limits-light.svg" width="460" alt="What it can't do">
  </picture>
</h3>

PM2.5 comes from Open-Meteo's CAMS model for a grid cell, not from a ground station, and around Delhi it can be more than twice the measured value in summer. YOLOv8n uses stand-in classes and misses most real waste, bins and saplings. The checks can't catch everything, such as a photo of a screen. Our own forecast model is trained for Greater Noida only; elsewhere tomorrow's number is the CAMS forecast. Photos count anywhere in India, and accounts have no ID check. Health tips are awareness, not medical advice. [More on each](docs/DETAILS.md#limitations)

---

<p align="center">
  Designed and built by <a href="https://github.com/ArslanML-Dev">Arslan Khan</a>, with help from AI tools<br>
  <a href="https://biomantra.vercel.app/about">Photo credits</a> &nbsp;·&nbsp; <a href="docs/DETAILS.md#credits-and-licences">Data and licences</a> &nbsp;·&nbsp; <a href="CONTRIBUTING.md">Contributing</a>
</p>
