"""Test the forecast the way it is really used, and write the results for the docs and the website.

Each test case is one day: at 06 UTC (11:30 in India) predict the mean PM2.5 of the next 24 hours.
What makes it realistic:
  * tomorrow's weather comes from that morning's forecasts (GFS and ECMWF), not from what happened;
  * a model is only ever trained on days before the ones it is tested on;
  * the answer is checked twice, against CAMS (what the model was trained on) and against a CPCB ground station.

Usage (from backend/), after the four fetch_*.py scripts:  python -m evaluation.forecast_eval
Writes models/evaluation.json and docs/evidence/evaluation/*.png
"""
import json
from pathlib import Path

import lightgbm as lgb
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402
from sklearn.linear_model import RidgeCV  # noqa: E402
from sklearn.metrics import confusion_matrix  # noqa: E402
from sklearn.pipeline import make_pipeline  # noqa: E402
from sklearn.preprocessing import StandardScaler  # noqa: E402

from app.forecast import CATEGORIES, build_features, pm25_to_category  # noqa: E402
from evaluation.places import PLACES  # noqa: E402

BACKEND = Path(__file__).resolve().parent.parent
DATA = BACKEND / "data" / "eval"
PLOTS = BACKEND.parent / "docs" / "evidence" / "evaluation"
HOME = "Greater Noida"
HOUR = 6  # UTC
SHIPPED_TEST = ("2026-03-08", "2026-10-25")  # the test period in the README
SEASONS = {12: "Winter", 1: "Winter", 2: "Winter", 3: "Pre-monsoon", 4: "Pre-monsoon", 5: "Pre-monsoon",
           6: "Monsoon", 7: "Monsoon", 8: "Monsoon", 9: "Monsoon", 10: "Post-monsoon", 11: "Post-monsoon"}
SEASON_ORDER = ["Winter", "Pre-monsoon", "Monsoon", "Post-monsoon"]
MIN_STATION_HOURS = 18  # stricter than the 16 of 24 hours CPCB asks for


def load_place(place: str) -> pd.DataFrame:
    """Hourly CAMS PM2.5 and weather of one place."""
    df = pd.read_parquet(DATA / f"{place}.parquet")
    df.index = df.index.as_unit("ns")  # pandas versions store times differently, and mixed units do not match
    return df.asfreq("h")


def load_weather(source: str, place: str) -> pd.DataFrame:
    """Published 24-hour weather forecasts of one place, indexed by the hour they are used."""
    df = pd.read_csv(DATA / f"{source}.csv")
    df = df[df["place"] == place]
    df.index = (pd.to_datetime(df["day"], utc=True) + pd.Timedelta(hours=HOUR)).dt.as_unit("ns")
    return df.drop(columns=["day", "place"]).sort_index()


def load_station(place: str) -> pd.Series:
    """Hourly PM2.5 measured by the CPCB ground station of one place."""
    s = pd.read_parquet(DATA / f"station_{place}.parquet")["station"]
    s.index = s.index.as_unit("ns")
    return s.asfreq("h")


def station_truth(place: str) -> pd.Series:
    """Mean of the station's next 24 hours, where at least 18 of them were measured."""
    s = load_station(place)
    return s.rolling(24, min_periods=MIN_STATION_HOURS).mean().shift(-24)


def with_weather(X: pd.DataFrame, forecast: pd.DataFrame) -> pd.DataFrame:
    """The same rows with "tomorrow's weather" replaced by what had been forecast. Days without one are dropped."""
    X = X.loc[X.index.intersection(forecast.index)].copy()
    X[forecast.columns] = forecast.loc[X.index]
    return X


def boosted(X: pd.DataFrame, y: pd.Series) -> lgb.LGBMRegressor:
    """LightGBM with the shipped settings and the shipped number of trees (321)."""
    return lgb.LGBMRegressor(n_estimators=321, learning_rate=0.03, num_leaves=31, random_state=42, verbose=-1,
                             n_jobs=4).fit(X, y)


def ridge(X: pd.DataFrame, y: pd.Series):
    """Linear regression with a small penalty, on standardised features."""
    return make_pipeline(StandardScaler(), RidgeCV(np.logspace(-2, 4, 13))).fit(X, y)


def categories(values: np.ndarray) -> list[str]:
    """CPCB category of each value."""
    return [pm25_to_category(v)[0] for v in values]


def score(truth: pd.Series, pred: pd.Series) -> dict:
    """Error, bias, R2, share of days in the right category, and how "Poor or worse" days were called."""
    ok = truth.notna() & pred.notna()
    y, p = truth[ok].to_numpy(), pred[ok].to_numpy()
    bad, called = y > 90, p > 90
    right = np.array(categories(y)) == np.array(categories(p))
    return {"days": int(ok.sum()), "mae": round(float(np.abs(p - y).mean()), 1),
            "rmse": round(float(np.sqrt(((p - y) ** 2).mean())), 1), "bias": round(float((p - y).mean()), 1),
            "r2": round(float(1 - ((p - y) ** 2).sum() / ((y - y.mean()) ** 2).sum()), 2),
            "category": round(float(right.mean()), 2),
            "poor_recall": round(float(called[bad].mean()), 2) if bad.any() else None,
            "poor_precision": round(float(bad[called].mean()), 2) if called.any() else None}


def compare(truth: pd.Series, table: pd.DataFrame) -> dict:
    """Score every column on exactly the same days (those where all of them have an answer)."""
    both = table.join(truth.rename("truth"), how="inner").dropna()
    return {name: score(both["truth"], both[name]) for name in table.columns}


def gain_interval(truth: pd.Series, a: pd.Series, b: pd.Series) -> list[float]:
    """95% interval of how much lower a's error is than b's (whole weeks redrawn 2,000 times)."""
    d = ((b - truth).abs() - (a - truth).abs()).dropna()
    weeks = [g.to_numpy() for _, g in d.groupby(d.index.tz_localize(None).to_period("W"))]
    rng = np.random.default_rng(0)
    draws = [np.concatenate([weeks[i] for i in rng.integers(0, len(weeks), len(weeks))]).mean() for _ in range(2000)]
    return [round(float(q), 1) for q in np.percentile(draws, [2.5, 97.5])]


def simple_guesses(df: pd.DataFrame, X: pd.DataFrame, y: pd.Series, before: pd.Timestamp) -> pd.DataFrame:
    """Rules that need no model: like this hour, like the last 24 hours, and usual for this time of year."""
    past = y[y.index < before - pd.Timedelta(hours=24)].dropna()
    usual = past.groupby(past.index.dayofyear).mean().reindex(range(1, 367)).interpolate(limit_direction="both")
    usual = pd.concat([usual, usual, usual]).rolling(31, center=True).mean().iloc[366:732]
    return pd.DataFrame({"same as now": df["pm25"].reindex(X.index), "same as the last 24 h": X["pm25_roll_mean_24"],
                         "usual for the date": usual.reindex(X.index.dayofyear).to_numpy()}, index=X.index)


def live_model() -> tuple[lgb.Booster, list[str]]:
    """The model that is on the live server."""
    return (lgb.Booster(model_file=str(BACKEND / "models" / "lgbm.txt")),
            json.loads((BACKEND / "models" / "feature_list.json").read_text()))


def shipped_answers(place: str) -> tuple[pd.DataFrame, pd.Series]:
    """What the live model says each day with perfect weather and with two real weather forecasts."""
    booster, names = live_model()
    X, y = build_features(load_place(place), "mean24", True)
    X = X[X.index.hour == HOUR][names].dropna()
    out = pd.DataFrame({"actual weather": booster.predict(X)}, index=X.index)
    for source in ("gfs", "ecmwf"):
        Z = with_weather(X, load_weather(source, place))
        out[f"{source} forecast"] = pd.Series(booster.predict(Z), index=Z.index)
    return out, y


def backtest(place: str = HOME, start: str = "2025-01-01") -> tuple[pd.DataFrame, pd.Series]:
    """Two years of honest predictions: every quarter, train on all earlier days, then predict that quarter."""
    df = load_place(place)
    X, y = build_features(df, "mean24", True)
    past_only = [c for c in X if not c.startswith("fut_")]
    rows = X.notna().all(axis=1) & y.notna()
    daily = X[(X.index.hour == HOUR) & X.notna().all(axis=1)]
    ec, gfs = with_weather(daily, load_weather("ecmwf", place)), with_weather(daily, load_weather("gfs", place))
    parts = []
    for q in pd.date_range(start, "2026-12-27", freq="QS", tz="UTC"):
        end = q + pd.DateOffset(months=3)
        seen = rows & (X.index < q - pd.Timedelta(hours=24))  # the last answers must be known before q
        test = daily[(daily.index >= q) & (daily.index < end)]
        out = simple_guesses(df, test, y, q)
        lin, tree = ridge(X[seen], y[seen]), boosted(X[seen], y[seen])
        lin_past = ridge(X.loc[seen, past_only], y[seen])
        tree_past = boosted(X.loc[seen, past_only], y[seen])
        out["linear, past only"] = lin_past.predict(test[past_only])
        out["LightGBM, past only"] = tree_past.predict(test[past_only])
        out["LightGBM, actual weather"] = tree.predict(test)
        for name, Z in (("ECMWF", ec), ("GFS", gfs)):
            z = Z.loc[Z.index.intersection(test.index)]
            out[f"linear, {name} forecast"] = pd.Series(lin.predict(z), index=z.index)
            out[f"LightGBM, {name} forecast"] = pd.Series(tree.predict(z), index=z.index)
        parts.append(out)
    return pd.concat(parts), y


def cams_forecast(place: str) -> pd.Series:
    """CAMS's own forecast of the same 24 hours, from the newest run a visitor could get at 06 UTC."""
    runs = pd.read_csv(DATA / "cams_runs.csv", parse_dates=["run"])
    runs = runs[(runs["place"] == place) & runs["ahead"].between(19, 42)]  # run 12 UTC the day before
    out = runs.groupby("run")["pm25"].mean()
    out.index = (out.index.tz_localize("UTC") + pd.Timedelta(hours=18)).as_unit("ns")
    return out


def by_season(truth: pd.Series, table: pd.DataFrame) -> dict:
    """compare() for each season."""
    season = table.index.month.map(SEASONS)
    return {s: compare(truth, table[season == s]) for s in SEASON_ORDER if (season == s).any()}


def as_seen_live(place: str = HOME) -> pd.Series:
    """The live model fed with exactly what the server has at 06 UTC.

    The last seven hours of "past" PM2.5 are then still the previous CAMS run's forecast, because the 00 UTC run is
    not out yet. The archive used everywhere else already holds the corrected hours.
    """
    booster, names = live_model()
    df, weather = load_place(place), load_weather("ecmwf", place)
    runs = pd.read_csv(DATA / "cams_runs.csv", parse_dates=["run"])
    out = {}
    for run, rows in runs[(runs["place"] == place) & runs["ahead"].between(12, 18)].groupby("run"):
        now = (run.tz_localize("UTC") + pd.Timedelta(hours=18)).as_unit("ns")
        if now not in weather.index:
            continue
        seen = df.loc[now - pd.Timedelta(hours=72):now].copy()
        seen.loc[seen.index[-7:], "pm25"] = rows["pm25"].to_numpy()
        X = with_weather(build_features(seen, "mean24", True)[0].loc[[now]], weather)
        out[now] = float(booster.predict(X[names])[0])
    return pd.Series(out)


def by_place() -> list[dict]:
    """The live model and two rivals in every place, from the start of the README test to now."""
    out = []
    for place, (_, _, where) in PLACES.items():
        answers, y = shipped_answers(place)
        X, _ = build_features(load_place(place), "mean24", True)
        table = pd.DataFrame({"live model": answers["ecmwf forecast"],
                              "same as the last 24 h": X["pm25_roll_mean_24"].reindex(answers.index)})
        table = table[SHIPPED_TEST[0]:]
        recent = table.join(cams_forecast(place).rename("CAMS own forecast"), how="inner")
        truth = station_truth(place)
        out.append({"place": place, "where": where, "cams": compare(y, table), "station": compare(truth, table),
                    "recent_cams": compare(y, recent), "recent_station": compare(truth, recent)})
    return out


def confusion(truth: pd.Series, pred: pd.Series) -> list[list[int]]:
    """Days per real category (rows) and predicted category (columns)."""
    both = pd.concat([truth, pred], axis=1).dropna().to_numpy()
    return confusion_matrix(categories(both[:, 0]), categories(both[:, 1]), labels=CATEGORIES).tolist()


INK, SOFT, SURFACE = "#1f1f1c", "#6b6a64", "#fcfcfb"
SHORT = ["Good", "Satisf.", "Moderate", "Poor", "V. poor", "Severe"]


def plot_confusion(cams: list[list[int]], station: list[list[int]]) -> None:
    """The two confusion matrices side by side, shaded by the share of each row."""
    fig, axes = plt.subplots(1, 2, figsize=(11, 5.2), facecolor=SURFACE)
    shades = matplotlib.colors.LinearSegmentedColormap.from_list("blue", [SURFACE, "#2a78d6"])
    for ax, grid, title in zip(axes, (cams, station), ("Checked against CAMS", "Checked against the ground station")):
        grid = np.array(grid)
        share = grid / np.maximum(grid.sum(1, keepdims=True), 1)
        ax.imshow(share, cmap=shades, vmin=0, vmax=1)
        for (r, c), n in np.ndenumerate(grid):
            ax.text(c, r, n or "", ha="center", va="center", color="white" if share[r, c] > 0.6 else INK,
                    fontweight="bold" if r == c else "normal")
        ax.set_xticks(range(6), SHORT, rotation=30, color=INK)
        ax.set_yticks(range(6), SHORT, color=INK)
        ax.set_xlabel("What the forecast said", color=SOFT)
        ax.set_ylabel("What the day was", color=SOFT)
        ax.set_title(f"{title} ({grid.sum()} days, {np.trace(grid) / grid.sum():.0%} right)", color=INK, fontsize=11)
        ax.spines[:].set_visible(False)
        ax.tick_params(length=0)
    fig.tight_layout()
    fig.savefig(PLOTS / "confusion_matrix.png", dpi=150)
    plt.close(fig)


def months(place: str = HOME) -> pd.DataFrame:
    """Mean PM2.5 of each month at the station and in CAMS, over the same hours since January 2025."""
    both = load_place(place)[["pm25"]].join(load_station(place), how="inner").dropna()["2025-01-01":]
    return both.groupby(both.index.month).mean().round(0)


def plot_months(table: pd.DataFrame) -> None:
    """CAMS and the station month by month."""
    fig, ax = plt.subplots(figsize=(9, 4.4), facecolor=SURFACE)
    ax.set_facecolor(SURFACE)
    names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    for column, colour, label in (("station", "#2a78d6", "Ground station"), ("pm25", "#eb6834", "CAMS model")):
        ax.plot(names, table[column], color=colour, lw=2, marker="o", ms=8, mec=SURFACE, mew=2, label=label)
    for i in (4, 10):
        for column in ("station", "pm25"):
            up = table[column].iloc[i] >= table.drop(columns=column).iloc[i, 0]
            ax.annotate(f"{table[column].iloc[i]:.0f}", (i, table[column].iloc[i]), (0, 10 if up else -18),
                        textcoords="offset points", ha="center", color=INK)
    ax.set_ylim(0)
    ax.set_ylabel("Mean PM2.5 (µg/m³)", color=SOFT)
    ax.grid(axis="y", color="#e6e5e0", lw=0.8)
    ax.set_axisbelow(True)
    ax.spines[:].set_visible(False)
    ax.tick_params(length=0, colors=INK)
    ax.legend(frameon=False, loc="upper center", ncols=2, labelcolor=INK)
    fig.tight_layout()
    fig.savefig(PLOTS / "cams_and_station.png", dpi=150)
    plt.close(fig)


def main() -> None:
    """Run every comparison and save it."""
    PLOTS.mkdir(parents=True, exist_ok=True)
    ship, y = shipped_answers(HOME)
    at_station = station_truth(HOME)
    back, _ = backtest()
    ours = back["LightGBM, ECMWF forecast"]
    recent = back.join(cams_forecast(HOME).rename("CAMS own forecast"), how="inner")
    live = pd.DataFrame({"from the archive": ship["ecmwf forecast"], "as the server sees it": as_seen_live()}).dropna()
    monthly = months()
    result = {
        "made_with": "python -m evaluation.forecast_eval", "home": HOME, "origin_hour_utc": HOUR,
        "live_model": {"readme_test_period": SHIPPED_TEST,
                       "readme_period_cams": compare(y, ship[SHIPPED_TEST[0]:SHIPPED_TEST[1]]),
                       "later_days_cams": compare(y, ship["2026-10-26":]),
                       "since_march_station": compare(at_station, ship[SHIPPED_TEST[0]:]),
                       "same_inputs_as_server": compare(y, live)},
        "backtest": {"start": str(back.index.min().date()), "end": str(back.index.max().date()),
                     "cams": compare(y, back), "station": compare(at_station, back),
                     "seasons_cams": by_season(y, back), "seasons_station": by_season(at_station, back),
                     "gain_over_last_24h_95": gain_interval(y, ours, back["same as the last 24 h"]),
                     "gain_over_past_only_95": gain_interval(y, ours, back["LightGBM, past only"]),
                     "confusion_labels": CATEGORIES, "confusion_cams": confusion(y, ours),
                     "confusion_station": confusion(at_station, ours)},
        "with_cams_forecast": {"start": str(recent.index.min().date()), "end": str(recent.index.max().date()),
                               "cams": compare(y, recent), "station": compare(at_station, recent),
                               "cams_gain_over_ours_95": gain_interval(y, recent["CAMS own forecast"],
                                                                       recent["LightGBM, ECMWF forecast"])},
        "places": by_place(),
        "months": {"month": monthly.index.tolist(), "station": monthly["station"].tolist(),
                   "cams": monthly["pm25"].tolist()},
    }
    (BACKEND / "models" / "evaluation.json").write_text(json.dumps(result, indent=1) + "\n", encoding="utf-8")
    plot_confusion(result["backtest"]["confusion_cams"], result["backtest"]["confusion_station"])
    plot_months(monthly)
    for title, part in (("live model, README period, CAMS", result["live_model"]["readme_period_cams"]),
                        ("server inputs", result["live_model"]["same_inputs_as_server"]),
                        ("backtest, CAMS", result["backtest"]["cams"]),
                        ("backtest, station", result["backtest"]["station"]),
                        ("with CAMS's forecast, CAMS", result["with_cams_forecast"]["cams"])):
        print(f"== {title}\n{pd.DataFrame(part).T.to_string()}")
    print({k: v for k, v in result["backtest"].items() if k.endswith("_95")},
          result["with_cams_forecast"]["cams_gain_over_ours_95"])


if __name__ == "__main__":
    main()
