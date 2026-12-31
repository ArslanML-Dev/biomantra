"""Download hourly PM2.5 (CAMS) and weather for every test place, from the same Open-Meteo APIs as the training data.

Usage (from backend/):  python -m evaluation.fetch_places
Writes data/eval/<place>.parquet. Finished places are skipped.
"""
import time
from pathlib import Path

import pandas as pd

from app.forecast import WEATHER_FIELDS, hourly_frame
from evaluation.places import PLACES
from scripts.fetch_history import OPENMETEO_URL, get_json
from scripts.fetch_weather import ARCHIVE_URL
from scripts.make_dataset import fill_short_gaps

OUT = Path(__file__).resolve().parent.parent / "data" / "eval"
START, END = "2022-08-01", "2026-12-28"


def series(url: str, lat: float, lon: float, fields: dict) -> pd.DataFrame:
    """One place, all years, hourly in UTC."""
    data = get_json(url, {"latitude": lat, "longitude": lon, "start_date": START, "end_date": END,
                          "hourly": ",".join(fields), "timezone": "UTC"})
    return hourly_frame(data["hourly"], fields)


def main() -> None:
    """Fetch each place once."""
    OUT.mkdir(parents=True, exist_ok=True)
    for place, (lat, lon, _) in PLACES.items():
        path = OUT / f"{place}.parquet"
        if path.exists():
            continue
        df = series(OPENMETEO_URL, lat, lon, {"pm2_5": "pm25"}).join(series(ARCHIVE_URL, lat, lon, WEATHER_FIELDS))
        df = df.apply(fill_short_gaps).asfreq("h")
        df.to_parquet(path)
        print(place, len(df), df.dropna().index.min(), df.dropna().index.max(), flush=True)
        time.sleep(3)


if __name__ == "__main__":
    main()
