"""Download what CAMS itself forecast, run by run (Open-Meteo's open data on AWS, which keeps about three months).

At 06 UTC the newest public run is the one from 12 UTC the day before (a run takes about ten hours to appear), so
that is the run a visitor would really get, and the one stored here.

Usage (from backend/):  python -m evaluation.fetch_cams_runs --start 2026-09-27 --end 2026-12-28
Writes data/eval/cams_runs.csv: run (UTC), place, hours ahead, PM2.5.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import fsspec
import numpy as np
import pandas as pd
from omfiles import OmFileReader

from evaluation.places import PLACES

OUT = Path(__file__).resolve().parent.parent / "data" / "eval" / "cams_runs.csv"
URL = "s3://openmeteo/data_run/cams_global/{:%Y/%m/%d}/1200Z/pm2_5.om"
STEP = 0.4  # CAMS grid in degrees, from 90S and 180W
HOURS = 49


def one_run(day: pd.Timestamp) -> pd.DataFrame | None:
    """First 49 hours of one run at the grid point nearest to each place."""
    try:
        fs = fsspec.filesystem("s3", anon=True)
        reader = OmFileReader.from_fsspec(fs, URL.format(day)[5:])
        parts = []
        for place, (lat, lon, _) in PLACES.items():
            values = reader[round((lat + 90) / STEP), round((lon + 180) / STEP), 0:HOURS]
            parts.append(pd.DataFrame({"run": day + pd.Timedelta(hours=12), "place": place,
                                       "ahead": np.arange(HOURS), "pm25": np.round(values, 1)}))
        return pd.concat(parts)
    except FileNotFoundError:
        print("missing run", day.date())
        return None


def main() -> None:
    """Fetch all runs that are still public."""
    parser = argparse.ArgumentParser()
    parser.add_argument("--start", default="2026-09-27")
    parser.add_argument("--end", default="2026-12-28")
    args = parser.parse_args()
    with ThreadPoolExecutor(12) as pool:
        frames = [f for f in pool.map(one_run, pd.date_range(args.start, args.end)) if f is not None]
    pd.concat(frames).to_csv(OUT, index=False)
    print(len(frames), "runs saved")


if __name__ == "__main__":
    main()
