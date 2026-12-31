"""The same as fetch_gfs.py for a second weather service: the ECMWF forecast (open data, CC BY 4.0, no key).

ECMWF's 00 UTC run is published an hour or two after 06 UTC, so these rows are slightly flattering; GFS is on time.
Two sources show whether a result depends on one weather model's habits. This archive's 0.25 degree files start in
February 2024.

Usage (from backend/):  python -m evaluation.fetch_ecmwf --start 2024-03-01 --end 2026-12-27
Writes data/eval/ecmwf.csv. Running it again carries on where it stopped.
"""
import argparse
import csv
import json
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor, as_completed
from datetime import date, timedelta
from pathlib import Path

import numpy as np

from evaluation.fetch_gfs import FIELDS, LEADS, at_places, get
from evaluation.places import PLACES

OUT = Path(__file__).resolve().parent.parent / "data" / "eval" / "ecmwf.csv"
BASE = "https://storage.googleapis.com/ecmwf-open-data/{d}/00z/ifs/0p25/oper/{d}000000-{h}h-oper-fc"
WANT = ("2t", "2d", "10u", "10v", "tp")


def one_lead(day: str, lead: int) -> dict[str, np.ndarray]:
    """All needed fields of one run at one lead time (rain counts from the start of the run)."""
    url = BASE.format(d=day, h=lead)
    rows = [json.loads(line) for line in get(url + ".index").decode().splitlines()]
    need = [r for r in rows if r["param"] in WANT and (r["param"] == "tp") == (lead == 6) or
            (lead == 30 and r["param"] == "tp")]
    return {r["param"]: at_places(get(url + ".grib2", f"{r['_offset']}-{r['_offset'] + r['_length'] - 1}"))
            for r in need}


def humidity(temp_k: np.ndarray, dew_k: np.ndarray) -> np.ndarray:
    """Relative humidity (%) from temperature and dew point (Magnus formula)."""
    def pressure(kelvin: np.ndarray) -> np.ndarray:
        c = kelvin - 273.15
        return np.exp(17.625 * c / (243.04 + c))
    return 100 * pressure(dew_k) / pressure(temp_k)


def one_day(day: date) -> list[list]:
    """The forecast issued at 00 UTC for 06 UTC to 06 UTC next day, as our six weather features per place."""
    stamp = day.strftime("%Y%m%d")
    with ThreadPoolExecutor(9) as pool:
        first, *leads = pool.map(lambda h: one_lead(stamp, h), [6, *LEADS])
    t = np.mean([x["2t"] for x in leads], axis=0) - 273.15
    rh = np.mean([humidity(x["2t"], x["2d"]) for x in leads], axis=0)
    u, v = np.array([x["10u"] for x in leads]), np.array([x["10v"] for x in leads])
    speed = np.hypot(u, v)
    rain = np.clip(leads[-1]["tp"] - first["tp"], 0, None) * 1000  # metres to mm
    safe = np.maximum(speed, 1e-6)
    cols = [t, rh, speed.mean(0) * 3.6, (-u / safe).mean(0), (-v / safe).mean(0), rain]
    return [[day.isoformat(), place, *(round(float(c[i]), 3) for c in cols)] for i, place in enumerate(PLACES)]


def main() -> None:
    """Download every missing day and append it to the CSV."""
    parser = argparse.ArgumentParser()
    parser.add_argument("--start", default="2024-03-01")
    parser.add_argument("--end", default="2026-12-27")
    args = parser.parse_args()
    OUT.parent.mkdir(parents=True, exist_ok=True)
    done = {row.split(",")[0] for row in OUT.read_text().splitlines()} if OUT.exists() else set()
    start, end = date.fromisoformat(args.start), date.fromisoformat(args.end)
    days = [start + timedelta(n) for n in range((end - start).days + 1)]
    days = [d for d in days if d.isoformat() not in done]
    failed = []
    with OUT.open("a", newline="") as f, ProcessPoolExecutor(6) as pool:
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
