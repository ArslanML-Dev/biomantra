"""Download real PM2.5 readings from CPCB ground stations (OpenAQ's public archive on AWS, no key).

One station per test place, the nearest with data in November 2026. Readings are averaged to hours.

Usage (from backend/):  python -m evaluation.fetch_stations
Writes data/eval/station_<place>.parquet. Finished stations are skipped.
"""
import gzip
import io
import re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pandas as pd
import requests

OUT = Path(__file__).resolve().parent.parent / "data" / "eval"
ARCHIVE = "https://openaq-data-archive.s3.amazonaws.com/"
STATIONS = {
    "Greater Noida": (6978, "Knowledge Park III"), "Noida": (5598, "Sector 125"),
    "Ghaziabad": (10919, "Sanjay Nagar"), "Faridabad": (10820, "Sector 30"),
    "Lucknow": (5659, "Lalbagh"), "Jaipur": (5633, "Police Commissionerate"),
    "Patna": (5652, "IGSC Planetarium"), "Kolkata": (10633, "Victoria"), "Mumbai": (6945, "Kurla"),
    "Hyderabad": (5647, "Sanathnagar"), "Bengaluru": (5548, "BTM Layout"), "Chennai": (11578, "Royapuram"),
}
YEARS = range(2022, 2027)
session = requests.Session()
session.mount("https://", requests.adapters.HTTPAdapter(pool_maxsize=64))


def get(url: str, **params) -> bytes:
    """GET with three tries."""
    for attempt in range(3):
        try:
            r = session.get(url, params=params, timeout=30)
            r.raise_for_status()
            return r.content
        except requests.RequestException:
            if attempt == 2:
                raise
    return b""


def day_files(station: int, year: int) -> list[str]:
    """Names of the daily files of one station and year (never more than 366, so one page is enough)."""
    listing = get(ARCHIVE, **{"list-type": 2, "prefix": f"records/csv.gz/locationid={station}/year={year}/"})
    return re.findall("<Key>([^<]*)", listing.decode())


def read_day(key: str) -> pd.DataFrame:
    """The PM2.5 rows of one daily file."""
    df = pd.read_csv(io.BytesIO(gzip.decompress(get(ARCHIVE + key))))
    return df.loc[df["parameter"] == "pm25", ["datetime", "value"]]


def hourly(rows: pd.DataFrame) -> pd.Series:
    """Hourly means in UTC. Impossible values (zero or less, 1,000 or more) are dropped.

    A stamp marks the end of its 15 minutes, so 10:15 to 11:00 all belong to the hour that starts at 10.
    """
    time = pd.to_datetime(rows["datetime"], utc=True) - pd.Timedelta(minutes=1)
    value = pd.to_numeric(rows["value"], errors="coerce").where(lambda v: (v > 0) & (v < 1000))
    return value.groupby(time.dt.floor("h")).mean().rename("station")


def main() -> None:
    """Fetch every station once."""
    OUT.mkdir(parents=True, exist_ok=True)
    for place, (station, name) in STATIONS.items():
        path = OUT / f"station_{place}.parquet"
        if path.exists():
            continue
        keys = [k for y in YEARS for k in day_files(station, y)]
        with ThreadPoolExecutor(48) as pool:
            rows = pd.concat(pool.map(read_day, keys))
        out = hourly(rows).asfreq("h")
        out.to_frame().to_parquet(path)
        print(f"{place} ({name}): {out.notna().sum()} hours, {out.index.min()} to {out.index.max()}", flush=True)


if __name__ == "__main__":
    main()
