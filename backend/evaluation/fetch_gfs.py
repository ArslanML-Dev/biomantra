"""Download REAL past weather forecasts (NOAA GFS archive on AWS, free, no key) for every test place.

For each day we take the 00 UTC run, which is public by about 05 UTC, and read what it said for the 24 hours after
06 UTC (11:30 in India). So nothing here was known later than the moment our forecast would have been made.
Only the few parts of each file that we need are downloaded.

Usage (from backend/):  python -m evaluation.fetch_gfs --start 2022-08-01 --end 2026-12-27
Writes data/eval/gfs.csv (one row per day and place). Running it again carries on where it stopped.
"""
import argparse
import csv
import threading
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor, as_completed
from datetime import date, timedelta
from pathlib import Path

import eccodes
import numpy as np
import requests

from evaluation.places import PLACES

OUT = Path(__file__).resolve().parent.parent / "data" / "eval" / "gfs.csv"
BASE = "https://noaa-gfs-bdp-pds.s3.amazonaws.com/gfs.{d}/00/atmos/gfs.t00z.pgrb2.0p25.f{h:03d}"
LEADS = range(9, 31, 3)  # 09, 12, ... 30 UTC: the 24 hours after 06 UTC
FIELDS = ["fut_temp_mean24", "fut_rh_mean24", "fut_wind_speed_mean24", "fut_wind_dir_sin_mean24",
          "fut_wind_dir_cos_mean24", "fut_precip_sum24"]
_local = threading.local()


def get(url: str, span: str | None = None) -> bytes:
    """GET a file, or a byte range of it, with three tries."""
    if not hasattr(_local, "session"):
        _local.session = requests.Session()
    for attempt in range(3):
        try:
            r = _local.session.get(url, timeout=60, headers={"Range": f"bytes={span}"} if span else {})
            r.raise_for_status()
            return r.content
        except requests.RequestException:
            if attempt == 2:
                raise
    return b""


def spans(index: str, lead: int) -> dict[str, str]:
    """Byte range of each field we need, from the .idx file that lists where each field starts."""
    rows = [line.split(":") for line in index.strip().splitlines()]
    want = {("TMP", "2 m above ground"): "t", ("RH", "2 m above ground"): "rh",
            ("UGRD", "10 m above ground"): "u", ("VGRD", "10 m above ground"): "v"}
    out = {}
    for i, row in enumerate(rows[:-1]):
        name = want.get((row[3], row[4]))
        total_rain = row[3] == "APCP" and row[5].startswith("0-") and lead in (6, 30)
        if name or total_rain:
            out[name or "rain"] = f"{row[1]}-{int(rows[i + 1][1]) - 1}"
    return out


def at_places(message: bytes) -> np.ndarray:
    """Values of one GRIB field at every place (bilinear between the four nearest 0.25 degree grid points)."""
    handle = eccodes.codes_new_from_message(message)
    grid = eccodes.codes_get_values(handle).reshape(721, 1440)  # 90N to 90S
    west = eccodes.codes_get(handle, "longitudeOfFirstGridPointInDegrees")  # 0 in GFS files, 180 in ECMWF files
    eccodes.codes_release(handle)
    out = []
    for lat, lon, _ in PLACES.values():
        y, x = (90 - lat) * 4, ((lon - west) % 360) * 4
        i, j = int(y), int(x)
        a, b = y - i, x - j
        out.append((1 - a) * (1 - b) * grid[i, j] + (1 - a) * b * grid[i, j + 1]
                   + a * (1 - b) * grid[i + 1, j] + a * b * grid[i + 1, j + 1])
    return np.array(out)


def one_lead(day: str, lead: int) -> dict[str, np.ndarray]:
    """All needed fields of one run at one lead time."""
    url = BASE.format(d=day, h=lead)
    parts = spans(get(url + ".idx").decode(), lead)
    if lead == 6:
        parts = {"rain": parts["rain"]}
    return {name: at_places(get(url, span)) for name, span in parts.items()}


def one_day(day: date) -> list[list]:
    """The forecast issued at 00 UTC for 06 UTC to 06 UTC next day, as our six weather features per place."""
    stamp = day.strftime("%Y%m%d")
    with ThreadPoolExecutor(9) as pool:
        first, *leads = pool.map(lambda h: one_lead(stamp, h), [6, *LEADS])
    t = np.mean([x["t"] for x in leads], axis=0) - 273.15
    rh = np.mean([x["rh"] for x in leads], axis=0)
    u, v = np.array([x["u"] for x in leads]), np.array([x["v"] for x in leads])
    speed = np.hypot(u, v)
    rain = np.clip(leads[-1]["rain"] - first["rain"], 0, None)
    safe = np.maximum(speed, 1e-6)
    cols = [t, rh, speed.mean(0) * 3.6, (-u / safe).mean(0), (-v / safe).mean(0), rain]  # km/h, "blowing from"
    return [[day.isoformat(), place, *(round(float(c[i]), 3) for c in cols)] for i, place in enumerate(PLACES)]


def main() -> None:
    """Download every missing day and append it to the CSV."""
    parser = argparse.ArgumentParser()
    parser.add_argument("--start", default="2022-08-01")
    parser.add_argument("--end", default="2026-12-27")
    args = parser.parse_args()
    OUT.parent.mkdir(parents=True, exist_ok=True)
    done = {row.split(",")[0] for row in OUT.read_text().splitlines()} if OUT.exists() else set()
    start, end = date.fromisoformat(args.start), date.fromisoformat(args.end)
    days = [start + timedelta(n) for n in range((end - start).days + 1)]
    days = [d for d in days if d.isoformat() not in done]
    failed = []
    with OUT.open("a", newline="") as f, ProcessPoolExecutor(8) as pool:
        writer = csv.writer(f)
        if not done:
            writer.writerow(["day", "place", *FIELDS])
        jobs = {pool.submit(one_day, d): d for d in days}
        for n, job in enumerate(as_completed(jobs), 1):
            try:
                writer.writerows(job.result())
                f.flush()
            except Exception as err:  # a run missing from the archive is skipped and reported
                failed.append((jobs[job].isoformat(), repr(err)[:120]))
            if n % 50 == 0:
                print(f"{n}/{len(days)} days, {len(failed)} missing", flush=True)
    print("missing:", failed)


if __name__ == "__main__":
    main()
