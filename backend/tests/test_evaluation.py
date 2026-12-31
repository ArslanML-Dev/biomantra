"""Tests for the evaluation: the sums behind the published numbers, and that no test day can see its own future."""
import numpy as np
import pandas as pd
import pytest

from app.forecast import build_features, load_checks
from evaluation.photo_eval import evaluate, interval, rates


def test_published_checks_add_up() -> None:
    """The website's tables come from the saved results, and every confusion matrix covers all its days."""
    checks = load_checks()
    days = {row["season"]: row for row in checks["seasons"]}
    assert sum(map(sum, checks["confusion_cams"])) == sum(d["cams"]["days"] for d in days.values())
    assert checks["station_mae"] > checks["cams_mae"] > 0
    for claim in checks["photos"]["claims"].values():
        counts = claim["approved_alone"]
        assert counts["tp"] + counts["fp"] + counts["fn"] + counts["tn"] == claim["photos"]


def test_precision_and_recall() -> None:
    """Two real, one of them found, one false alarm."""
    r = rates([True, True, False, False], [True, False, True, False])
    assert (r["tp"], r["fp"], r["fn"], r["tn"], r["precision"], r["recall"]) == (1, 1, 1, 1, 0.5, 0.5)
    assert rates([True], [False])["precision"] is None
    assert interval(5, 10) == [0.24, 0.76]


def test_unsure_photos_are_left_out() -> None:
    """A photo a person could not judge counts neither for nor against the AI."""
    scores = [{"id": "a", "sapling": "0.9", "segregated_bin": "0", "dumping_report": "0"},
              {"id": "b", "sapling": "0.9", "segregated_bin": "0", "dumping_report": "0"}]
    result = evaluate(scores, {"a": "sapling", "b": "unsure"})["sapling"]
    assert result["photos"] == 1 and result["approved_alone"]["tp"] == 1


def test_past_features_never_see_the_future() -> None:
    """Changing everything after an hour changes none of that hour's past-only features."""
    index = pd.date_range("2026-01-01", periods=200, freq="h", tz="UTC")
    rng = np.random.default_rng(0)
    df = pd.DataFrame(rng.random((200, 6)), index, ["pm25", "temp", "rh", "wind_speed", "wind_dir", "precip"])
    changed = df.copy()
    changed.iloc[101:] = 999.0
    before, after = (build_features(d, "mean24")[0].iloc[100] for d in (df, changed))
    assert before.equals(after)


def test_a_day_without_a_published_weather_forecast_is_dropped() -> None:
    """The test never falls back to the weather that really came."""
    pytest.importorskip("matplotlib")
    pytest.importorskip("sklearn")
    from evaluation.forecast_eval import with_weather
    days = pd.date_range("2026-01-01", periods=3, freq="D", tz="UTC")
    X = pd.DataFrame({"pm25_lag_1": [1.0, 2.0, 3.0], "fut_temp_mean24": [9.0, 9.0, 9.0]}, index=days)
    out = with_weather(X, pd.DataFrame({"fut_temp_mean24": [20.0, 21.0]}, index=days[:2]))
    assert out["fut_temp_mean24"].tolist() == [20.0, 21.0] and len(out) == 2
