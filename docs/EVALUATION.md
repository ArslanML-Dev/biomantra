# How good is it, really?

The first test of the forecast used the weather that actually came, one simple rival and one place. This page is the harder test: weather forecasts as they were published at the time, stronger rivals, four seasons, twelve cities and real ground stations. The photo check gets its first proper test too. Some results are worse than what this project said before, and those claims have been corrected.

Everything comes from [`backend/evaluation/`](../backend/evaluation). The numbers are saved in [`evaluation.json`](../backend/models/evaluation.json) and [`photo_evaluation.json`](../backend/models/photo_evaluation.json).

## In short

- **With real weather forecasts the error is 19.4 µg/m³, not 18.1**, in the same test period, checked against CAMS (the air model that our model learned from). With the weather that really came, the same days give 18.5.
- **Against the ground station the error is 38.4 µg/m³**, twice as large. CAMS shows far more dust here from March to August than the station measures, and our model copies that.
- **It beats simple rules, but not CAMS itself.** Over two years it is 1.4 to 4.3 µg/m³ better than "same as the last 24 hours". On the 91 days where CAMS's own forecast is still public, CAMS had 13.5 and we had 16.3.
- **The weather forecast adds nothing we can measure over two years.** Without it the error is the same, 18.6. It helps in winter and hurts before the monsoon.
- **The photo AI is weak.** It let through 2 of 50 real waste photos. Of the 9 photos it would have approved as dumped waste, 1 was.

## The forecast

### How it was tested

One forecast a day at 06:00 UTC (11:30 in India), for the mean PM2.5 of the next 24 hours.

- **Tomorrow's weather** comes from the archived 00 UTC runs of two weather services, [NOAA GFS](https://registry.opendata.aws/noaa-gfs-bdp-pds/) and [ECMWF](https://www.ecmwf.int/en/forecasts/datasets/open-data). The GFS run is public by then. ECMWF's appears an hour or two later, so a visitor at 06 UTC would get its run from the evening before, and the ECMWF rows are slightly flattering.
- **No peeking.** In the two-year test, each quarter is predicted by a model trained only on earlier days, with the settings of the live model.
- **Two answers to check against:** CAMS, as Open-Meteo serves it, and CPCB ground stations from [OpenAQ's archive](https://openaq.org). The station here is Knowledge Park III, about 2 km away. A day counts if the station measured at least 18 of its 24 hours.
- **CAMS's own forecast** is public for about three months only. We use the run from 12 UTC the day before, the newest one a visitor could get.

### Two years against stronger rivals

1 January 2025 to 27 December 2026: 726 days against CAMS, 566 against the station. MAE is the mean error in µg/m³. The last three columns are against CAMS, and Poor+ means Poor or worse.

| Way to guess tomorrow | MAE, CAMS | MAE, station | Right category, CAMS | Poor+ recall | Poor+ precision |
|:--|--:|--:|--:|--:|--:|
| same as now | 25.6 | 49.5 | 43% | 0.65 | 0.88 |
| same as the last 24 h | 21.4 | 48.1 | 56% | 0.8 | 0.8 |
| usual for the date | 33.9 | 27.9 | 35% | 0.42 | 0.73 |
| linear, past only | 19.1 | 42.2 | 61% | 0.78 | 0.86 |
| LightGBM, past only | 18.6 | 43.8 | 60% | 0.81 | 0.84 |
| LightGBM, actual weather | 17.7 | 39.5 | 59% | 0.75 | 0.82 |
| linear, ECMWF forecast | 18.8 | 43.8 | 60% | 0.83 | 0.82 |
| **LightGBM, ECMWF forecast** | 18.6 | 40.0 | 57% | 0.76 | 0.8 |
| linear, GFS forecast | 21.4 | 39.3 | 52% | 0.65 | 0.89 |
| LightGBM, GFS forecast | 21.2 | 47.3 | 56% | 0.71 | 0.87 |

"Usual for the date" is the average of earlier years. It has the worst error against CAMS and the best against the station, because in these two years CAMS put much more dust in the air than in the years before, and the station did not see it.

GFS runs too hot and dry around Delhi (it was off by about 26 points of humidity on average), which is why its rows are worse. The live app takes Open-Meteo's own mix of weather models, which has no public archive of past forecasts that we could reach, so its true row should be near these two.

### By season

| Season | Days | Ours, CAMS | Last 24 h, CAMS | Days with station | Ours, station | Bias, station |
|:--|--:|--:|--:|--:|--:|--:|
| Winter | 176 | 18.3 | 25.5 | 98 | 33.2 | +3.4 |
| Pre-monsoon | 184 | 26.3 | 27.1 | 165 | 57.7 | +51.3 |
| Monsoon | 244 | 14.7 | 16.2 | 199 | 28.8 | +26.2 |
| Post-monsoon | 122 | 15.1 | 17.6 | 104 | 39.9 | -20.2 |

Before the monsoon our forecast is 51 µg/m³ too high on average at the station. After the monsoon, when the smoke comes, it is 20 too low.

![PM2.5 by month at the ground station and in CAMS. In May CAMS shows 124 and the station 49. In November CAMS shows 114 and the station 152](evidence/evaluation/cams_and_station.png)

Neighbouring stations in Noida and Faridabad show the same summer gap. In Ghaziabad it is smaller.

### Which category?

![Confusion matrices. Against CAMS 57% of 726 days are in the right category, against the station 35% of 566](evidence/evaluation/confusion_matrix.png)

Against CAMS the category is right on 57% of days and at most one step off on 95%. Against the station it is right on 35% and at most one step off on 68%. The forecast never said Severe. The station had 10 such days.

### Twelve cities

The live model, trained only on Greater Noida, from 8 March 2026 on. The app uses it only within 40 km; elsewhere it shows CAMS's forecast.

| Place | Ours, CAMS | Last 24 h, CAMS | Ours, station | Last 24 h, station | Ours, CAMS* | CAMS's own forecast* |
|:--|--:|--:|--:|--:|--:|--:|
| Greater Noida (trained here) | 19.2 | 23.5 | 38.4 | 45.2 | 17.2 | 13.5 |
| Noida (within 40 km) | 24.8 | 28.5 | 42.2 | 56.4 | 19.9 | 14.4 |
| Ghaziabad (within 40 km) | 16.8 | 19.9 | 29.2 | 31.6 | 19.4 | 13.6 |
| Faridabad (within 40 km) | 24.8 | 28.5 | 43.0 | 43.3 | 19.8 | 14.4 |
| Lucknow | 12.2 | 14.6 | 23.3 | 22.6 | 16.8 | 15.2 |
| Jaipur | 13.6 | 9.0 | 13.7 | 17.3 | 18.1 | 6.8 |
| Patna | 11.6 | 14.3 | 29.7 | 29.1 | 17.2 | 10.7 |
| Kolkata | 11.5 | 12.3 | 20.8 | 22.4 | 16.7 | 16.7 |
| Mumbai | 13.4 | 6.0 | 15.5 | 19.4 | 9.7 | 7.5 |
| Hyderabad | 13.2 | 5.6 | 14.6 | 7.5 | 10.1 | 3.9 |
| Bengaluru | 15.6 | 4.6 | 12.8 | 8.4 | 10.9 | 2.9 |
| Chennai | 13.4 | 4.3 | 11.9 | 8.2 | 11.7 | 3.1 |

\* The 91 days from 28 September 2026 for which CAMS's own forecast is public.

Outside its home the model is no use where the air is steady: in Jaipur, Mumbai, Hyderabad, Bengaluru and Chennai, "same as the last 24 hours" beats it. That supports using CAMS there. CAMS's own forecast was also better in the four places where the app uses our model. For Greater Noida the difference is not certain (95% range: 0.3 worse to 5.9 better), because 91 days are few.

One more check: at 06 UTC the server's last few hours of "past" PM2.5 are themselves a CAMS forecast that is corrected later. With exactly those inputs the model did no worse (16.1 against 17.2).

## The photo check

### How it was tested

196 real photos, drawn at random with a fixed seed before the AI saw any: 50 of litter or dumped waste, 35 of bins, 46 of saplings, 30 look-alikes (set tables, houseplants) and 35 ordinary scenes. They come from [Open Images](https://storage.googleapis.com/openimages/web/index.html) and Wikimedia Commons; [`photo_set.csv`](../backend/evaluation/photo_set.csv) has every author and licence. Four sapling photos could not be downloaded and were left out.

Each photo is judged as if it had been sent for each of the three claims. The clean-up claim needs a before and an after photo and is not tested.

**These labels are not ours yet.** Other people gave them for other purposes, and some are loose: a few "bins" are letter boxes. A person will label all 196 for our question, and then this table is made again.

### Results

| Claim | Real ones | Not rejected (recall) | Approved alone | Of those, right (precision) |
|:--|--:|--:|--:|--:|
| Dumped waste | 50 | 2 (4%, 95% range 1 to 13%) | 9 | 1 (11%, 2 to 44%) |
| Waste bin | 35 | 5 (14%, 6 to 29%) | 20 | 3 (15%, 5 to 36%) |
| Sapling | 46 | 4 (9%, 3 to 20%) | 0 | none |

Precision depends on the mix of photos, and this set has many look-alikes on purpose. Recall does not.

### Why: the stand-in classes

YOLOv8n knows the 80 everyday things of the COCO dataset. Waste, bins and saplings are not among them, so the rules look for something near them:

| We ask for | The AI looks for | What goes wrong |
|:--|:--|:--|
| Dumped waste | Two or more bottles, cups, bowls or cutlery | A heap of plastic bags, rubble or paper has none it can recognise. A set dinner table has plenty: one scored 0.85. |
| A waste bin | One bottle, cup, bowl or piece of cutlery | It never looks for the bin itself. |
| A sapling | A potted plant | A sapling in the ground is not in a pot. A houseplant is. |

These classes were a way to start without training data. This test shows they should not decide anything alone. The fix is to let a person decide, and to train a small model on labelled photos of real reports.

## What this test can't tell

- One station per city, and stations have gaps and faults of their own.
- Two years have two of each season, and one winter can differ a lot from the next.
- The photos were taken by photographers, not by people sending a report from a phone.

## Run it again

```bash
cd backend
pip install -r requirements.txt -r evaluation/requirements.txt
python -m evaluation.fetch_places          # CAMS and weather, 12 cities
python -m evaluation.fetch_stations        # ground stations
python -m evaluation.fetch_gfs             # past weather forecasts, about 40 GB read, little kept
python -m evaluation.fetch_ecmwf
python -m evaluation.fetch_cams_runs       # only about three months are public, so a later run covers other days
python -m evaluation.forecast_eval         # half a minute
python -m evaluation.photo_set && python -m evaluation.photo_eval
```

Data: Open-Meteo (CC BY 4.0) with Copernicus CAMS, NOAA GFS, ECMWF open data (CC BY 4.0), CPCB through OpenAQ.
