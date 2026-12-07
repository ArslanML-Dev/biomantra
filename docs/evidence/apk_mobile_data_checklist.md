# APK on a real phone over mobile data (P0-T3, D3-T4)

Fill the **Result** column with what really happened, including failures. Save screenshots as
`docs/evidence/screens/apk_<step>.png`.

**APK:** `BioMantra.apk` in the repo folder (not in Git), built 2026-12-07 with `CAP_RELEASE=1`
(https only). Its default server is `https://biomantra-api.onrender.com`.
**Geofence:** 25 km around the campus point 28.4725, 77.4889 (`GEOFENCE_RADIUS_KM`, `LAT`, `LON` in `backend/app/config.py`).

| | |
|---|---|
| Phone model | |
| Android version | |
| Date and time (IST) | |
| Network (operator, 4G/5G) | |
| Inside the 25 km geofence? | |

## Before you start
1. Uninstall any older Bio Mantra app. This also clears an old saved server address such as `192.168.1.19`.
2. Copy the new `BioMantra.apk` to the phone (Drive, WhatsApp to yourself, or USB), open it and allow **Install unknown apps** when Android asks.
3. Turn **Wi-Fi off** and **mobile data on**.
4. Note the time. Monday–Saturday 09:00–21:00 IST the backend is kept awake. Outside those hours the first request wakes it (about 25 s measured on 2026-12-07).

## Steps

| # | Do this | Expected | Result |
|---|---|---|---|
| 1 | Open the app | It starts without a crash and shows the user picker or Home | |
| 2 | Open ⚙ Settings | The Server URL is empty or `https://biomantra-api.onrender.com` | |
| 3 | Go to Home and wait | A PM2.5 number and AQI category appear. Note the seconds it took | |
| 4 | Switch to Hindi | The forecast text and the tip change to Hindi | |
| 5 | Go to Act, pick an action, allow camera and location when asked | The live camera opens; no gallery picker | |
| 6 | Take the photo and submit | A result with a reason. **Outside the geofence a rejection for location is correct.** Inside: approved or sent for review | |
| 7 | Android Settings → Apps → Bio Mantra → Permissions → Location → Don't allow, then submit again | The message "Please allow location access, then try again." (no endless spinner) | |
| 8 | Open Leaderboard, then Map | Both load; the map shows tiles and any hotspots | |
| 9 | Airplane mode on, then reload the forecast on Home | An error message with a **Try again** button | |
| 10 | Airplane mode off, tap **Try again** | The forecast loads | |
| 11 | Switch to another app and back; then force-close and reopen | The app keeps working | |

## What we learned
(Fill in after the test.)
