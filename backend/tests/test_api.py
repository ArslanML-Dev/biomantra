"""API tests with FastAPI TestClient; YOLO is mocked (SPEC §12)."""
import io
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pandas as pd
import pytest
import requests
from fastapi.testclient import TestClient
from PIL import Image

from app import main, security, staff, verify
from app.config import settings
from app.db import get_conn
from tests.test_verify import make_image

PLANT = [{"name": "potted plant", "conf": 0.9, "box": [10, 20, 200, 300]}]


@pytest.fixture
def client(fresh_db: Path, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    """TestClient with a temp DB, temp uploads folder and a fake YOLO."""
    monkeypatch.setattr(main, "UPLOADS_DIR", fresh_db)
    monkeypatch.setattr(verify, "detect", lambda image: PLANT)
    monkeypatch.setattr(security, "POW_REQUIRED", False)  # the bot check has its own tests below
    security._hits.clear()
    with TestClient(main.app) as test_client:
        sign_up(test_client)
        yield test_client


PASSWORD = "monsoon-lamp-42"


def sign_up(client: TestClient, username: str = "aarav", institution_id: int = 1, role: str = "member") -> dict:
    """Create an account with the given role; this client is then signed in as that person."""
    resp = client.post("/auth/register", json={"username": username, "password": PASSWORD, "name": username.title(),
                                               "institution_id": institution_id})
    assert resp.status_code == 200, resp.text
    if role != "member":
        with get_conn() as conn:
            conn.execute("UPDATE users SET role = ? WHERE username = ?", (role, username))
    return resp.json()


def jpeg_bytes(seed: int) -> bytes:
    """A test picture encoded as JPEG."""
    buf = io.BytesIO()
    make_image(seed).save(buf, "JPEG")
    return buf.getvalue()


def post_action(client: TestClient, seed: int = 1, **overrides) -> dict:
    """POST /actions with sensible defaults; overrides replace form fields."""
    data = {"action_type": "sapling", "lat": settings.LAT, "lon": settings.LON,
            "client_time": datetime.now(timezone.utc).isoformat()}
    data.update(overrides)
    resp = client.post("/actions", data=data, files={"photo": ("p.jpg", jpeg_bytes(seed), "image/jpeg")})
    assert resp.status_code == 200, resp.text
    return resp.json()


def test_health(client: TestClient) -> None:
    """GET /health is ok."""
    assert client.get("/health").json()["ok"] is True


def test_action_approved_then_leaderboard(client: TestClient) -> None:
    """A confident sapling is approved for 4 points and shows on the leaderboard."""
    result = post_action(client)
    assert result["status"] == "approved" and result["points"] == 4
    assert result["detections"] == PLANT
    board = client.get("/leaderboard", params={"scope": "institutions"}).json()
    assert board[0]["name"] == "CSE-DS" and board[0]["points_week"] == 4
    users = client.get("/leaderboard", params={"scope": "users"}).json()
    assert users[0]["id"] == 1 and len(users) == 1


def test_duplicate_and_fraud_rejected(client: TestClient) -> None:
    """Same photo twice, far location and old client_time are rejected before AI."""
    post_action(client)
    assert verify.REASON_DUPLICATE in post_action(client)["reasons"]
    far = post_action(client, seed=5, lat=19.07, lon=72.87)
    assert far["status"] == "rejected" and verify.REASON_GEOFENCE in far["reasons"]
    old = post_action(client, seed=9, client_time="2020-01-01T00:00:00Z")
    assert old["status"] == "rejected" and verify.REASON_CLOCK in old["reasons"]


def test_review_then_admin_approve(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """A 0.45 dumping report goes to review; admin approval gives points and a hotspot."""
    litter = [{"name": "bottle", "conf": 0.5, "box": [0, 0, 1, 1]},
              {"name": "cup", "conf": 0.4, "box": [0, 0, 1, 1]}]
    monkeypatch.setattr(verify, "detect", lambda image: litter)
    result = post_action(client, action_type="dumping_report")
    assert result["status"] == "needs_review" and result["points"] == 0
    assert client.get("/admin/review").status_code == 403  # signed in, but not staff
    headers = {"X-Admin-Token": settings.ADMIN_TOKEN}
    queue = client.get("/admin/review", headers=headers).json()
    assert [q["id"] for q in queue] == [result["id"]]
    done = client.post(f"/admin/review/{result['id']}", headers=headers,
                       json={"decision": "approve"}).json()
    assert done == {"id": result["id"], "status": "approved", "points": 2}
    assert client.get("/hotspots").json()[0]["open"] is True


def test_cleanup_before_after_flow(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """Littered before + clean after is approved and closes a nearby hotspot; still littered is rejected."""
    bottle = {"name": "bottle", "conf": 0.8, "box": [0, 0, 1, 1]}
    monkeypatch.setattr(verify, "detect", lambda image: [bottle, bottle])
    report = post_action(client, action_type="dumping_report")
    assert report["status"] == "approved"
    assert client.get("/hotspots").json()[0]["open"] is True

    # before photo has 3 bottles, after photo has none (detect sees the after photo first, then before)
    calls = iter([[], [bottle] * 3])
    monkeypatch.setattr(verify, "detect", lambda image: next(calls))
    files = {"photo": ("after.jpg", jpeg_bytes(21), "image/jpeg"),
             "before_photo": ("before.jpg", jpeg_bytes(22), "image/jpeg")}
    data = {"action_type": "cleanup", "lat": settings.LAT + 0.0005, "lon": settings.LON,
            "client_time": datetime.now(timezone.utc).isoformat()}
    clean = client.post("/actions", data=data, files=files).json()
    assert clean["status"] == "approved" and clean["points"] == 5
    assert client.get("/hotspots").json()[0]["open"] is False

    monkeypatch.setattr(verify, "detect", lambda image: [bottle] * 3)
    files = {"photo": ("after.jpg", jpeg_bytes(31), "image/jpeg"),
             "before_photo": ("before.jpg", jpeg_bytes(32), "image/jpeg")}
    dirty = client.post("/actions", data=data, files=files).json()
    assert dirty["status"] == "rejected" and verify.REASON_REJECTED in dirty["reasons"]


def test_cleanup_without_before_photo_is_400(client: TestClient) -> None:
    """A cleanup must include the before photo."""
    resp = client.post("/actions", data={"action_type": "cleanup", "lat": settings.LAT,
                                         "lon": settings.LON, "client_time": datetime.now(timezone.utc).isoformat()},
                       files={"photo": ("p.jpg", jpeg_bytes(41), "image/jpeg")})
    assert resp.status_code == 400


def test_phone_photo_exif_rotation_is_applied(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """A sideways-stored phone JPEG with EXIF orientation 6 reaches YOLO upright (portrait)."""
    seen = {}
    monkeypatch.setattr(verify, "detect", lambda image: seen.setdefault("size", image.size) and PLANT)
    exif = Image.Exif()
    exif[0x0112] = 6  # Orientation: rotate 90° clockwise to display
    buf = io.BytesIO()
    make_image(3).resize((400, 200)).save(buf, "JPEG", exif=exif)
    data = {"action_type": "sapling", "lat": settings.LAT, "lon": settings.LON,
            "client_time": datetime.now(timezone.utc).isoformat()}
    resp = client.post("/actions", data=data, files={"photo": ("p.jpg", buf.getvalue(), "image/jpeg")})
    assert resp.status_code == 200, resp.text
    assert seen["size"] == (200, 400)


def test_too_large_upload_is_413(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """Uploads above the size limit are refused before decoding."""
    monkeypatch.setattr(main, "MAX_UPLOAD_BYTES", 1000)
    data = {"action_type": "sapling", "lat": settings.LAT, "lon": settings.LON,
            "client_time": datetime.now(timezone.utc).isoformat()}
    resp = client.post("/actions", data=data, files={"photo": ("p.jpg", jpeg_bytes(4), "image/jpeg")})
    assert resp.status_code == 413


def device_weather(hours_back: int = 72, hours_ahead: int = 48) -> dict:
    """An Open-Meteo-style hourly weather block around the current hour."""
    now = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
    times = [now + timedelta(hours=h) for h in range(-hours_back, hours_ahead)]
    n = len(times)
    return {"time": [t.strftime("%Y-%m-%dT%H:%M") for t in times], "temperature_2m": [20.0] * n,
            "relative_humidity_2m": [60.0] * n, "wind_speed_10m": [5.0] * n,
            "wind_direction_10m": [180.0] * n, "precipitation": [0.0] * n}


def test_forecast_with_device_weather(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """POST /forecast uses the device's weather (server weather fetch never called) and is not cached."""
    from app import forecast
    weather = device_weather()
    idx = pd.to_datetime(weather["time"], utc=True)
    monkeypatch.setattr(forecast, "fetch_air", lambda lat, lon: pd.DataFrame({"pm25": 80.0}, index=idx))
    monkeypatch.setattr(forecast, "fetch_hourly", lambda *a, **k: pytest.fail("server must not fetch weather"))
    forecast._cache.clear()
    resp = client.post("/forecast", json={"lang": "hi", "weather": weather})
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["pm25_now"] == 80.0 and body["category"] and "चिकित्सा" in body["disclaimer"]
    assert forecast._cache == {}
    history = body["history"]  # past hourly PM2.5 for the chart: only measured hours, never the future
    assert 0 < len(history) <= forecast.HISTORY_HOURS and all(h["pm25"] == 80.0 for h in history)
    assert history[-1]["t"] <= pd.Timestamp.now(tz="UTC").strftime("%Y-%m-%dT%H:00Z")
    meta = client.get("/meta").json()
    assert meta["location"] == {"lat": settings.LAT, "lon": settings.LON}


def test_forecast_with_device_air(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """With PM2.5 from the device too, the server never has to ask Open-Meteo; bad values are refused."""
    from app import forecast
    monkeypatch.setattr(forecast, "fetch_hourly", lambda *a, **k: pytest.fail("server must not fetch anything"))
    monkeypatch.setattr(forecast, "_air_cache", {})
    weather = device_weather()
    air = {"time": weather["time"], "pm2_5": [90.0] * len(weather["time"])}
    resp = client.post("/forecast", json={"weather": weather, "air": air})
    assert resp.status_code == 200, resp.text
    assert resp.json()["pm25_now"] == 90.0 and len(resp.json()["outlook"]) == 36 and forecast._air_cache == {}
    for bad in ({**air, "pm2_5": [-1.0] * len(air["time"])}, {**air, "pm2_5": [1.0]}):
        assert client.post("/forecast", json={"weather": weather, "air": bad}).status_code == 422


def test_forecast_rejects_bad_device_weather(client: TestClient) -> None:
    """Out-of-range values, wrong lengths and gaps in time are refused with 422."""
    bad_rh = device_weather()
    bad_rh["relative_humidity_2m"][5] = 150
    short = device_weather()
    short["precipitation"] = short["precipitation"][:-1]
    gap = device_weather()
    del gap["time"][10]
    for weather in (bad_rh, short, gap):
        assert client.post("/forecast", json={"weather": weather}).status_code == 422


def rate_limited(*args, **kwargs) -> None:
    """Stand-in for fetch_hourly when Open-Meteo answers 429 Too Many Requests."""
    raise requests.HTTPError("429 Client Error: Too Many Requests")


@pytest.fixture
def forecast_mod(monkeypatch: pytest.MonkeyPatch):
    """The forecast module with empty caches, no retry pause and fake air-quality data."""
    from app import forecast
    weather = device_weather()
    idx = pd.to_datetime(weather["time"], utc=True)
    monkeypatch.setattr(forecast, "fetch_air", lambda lat, lon: pd.DataFrame({"pm25": 80.0}, index=idx))
    monkeypatch.setattr(forecast, "RETRY_PAUSE_SECONDS", 0)
    forecast._cache.clear()
    yield forecast
    forecast._cache.clear()


def server_weather_ok(url, lat, lon, fields):
    """Stand-in for fetch_hourly when Open-Meteo answers the server normally."""
    from app import forecast
    return forecast.hourly_frame(device_weather(), fields)


def age_cached_forecast(forecast_mod, seconds: float) -> None:
    """Pretend the server's cached forecast was made `seconds` earlier."""
    key = forecast_mod.location_key(settings.LAT, settings.LON)
    made_at, core = forecast_mod._cache[key]
    forecast_mod._cache[key] = (made_at - seconds, core)


def test_get_forecast_retries_once_after_429(client: TestClient, forecast_mod, monkeypatch: pytest.MonkeyPatch) -> None:
    """GET /forecast: first weather fetch is rate-limited, the retry works -> a fresh forecast."""
    calls = []

    def flaky(url, lat, lon, fields):
        calls.append(url)
        if len(calls) == 1:
            rate_limited()
        return forecast_mod.hourly_frame(device_weather(), fields)

    monkeypatch.setattr(forecast_mod, "fetch_hourly", flaky)
    resp = client.get("/forecast")
    assert resp.status_code == 200, resp.text
    assert resp.json()["stale"] is False and len(calls) == 2


def test_get_forecast_serves_own_older_forecast_as_stale(client: TestClient, forecast_mod,
                                                         monkeypatch: pytest.MonkeyPatch) -> None:
    """Server-made forecast 31 min old + Open-Meteo now answering 429 -> that forecast, marked stale."""
    monkeypatch.setattr(forecast_mod, "fetch_hourly", server_weather_ok)
    first = client.get("/forecast").json()
    assert first["stale"] is False
    age_cached_forecast(forecast_mod, 31 * 60)
    monkeypatch.setattr(forecast_mod, "fetch_hourly", rate_limited)
    resp = client.get("/forecast?lang=hi")
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["stale"] is True and body["pm25_tomorrow"] == first["pm25_tomorrow"]
    assert "चिकित्सा" in body["disclaimer"]


def test_get_forecast_older_than_6h_is_clear_503(client: TestClient, forecast_mod,
                                                 monkeypatch: pytest.MonkeyPatch) -> None:
    """Server-made forecast over 6 h old is not shown: 503 with a message saying why."""
    monkeypatch.setattr(forecast_mod, "fetch_hourly", server_weather_ok)
    client.get("/forecast")
    age_cached_forecast(forecast_mod, forecast_mod.STALE_MAX_SECONDS + 1)
    monkeypatch.setattr(forecast_mod, "fetch_hourly", rate_limited)
    resp = client.get("/forecast")
    assert resp.status_code == 503
    detail = resp.json()["detail"]
    assert "air data" in detail and "try again" in detail


def test_posted_forecast_is_not_served_by_get(client: TestClient, forecast_mod,
                                              monkeypatch: pytest.MonkeyPatch) -> None:
    """A forecast made from browser-posted weather is never cached or shown to anyone else via GET."""
    monkeypatch.setattr(forecast_mod, "fetch_hourly", rate_limited)
    posted = client.post("/forecast", json={"weather": device_weather()})
    assert posted.status_code == 200 and posted.json()["stale"] is False
    assert forecast_mod._cache == {}
    resp = client.get("/forecast")
    assert resp.status_code == 503 and "air data" in resp.json()["detail"]


@pytest.mark.parametrize("lat, lon", [("nan", "nan"), ("inf", "77.4"), ("91", "77.4")])
def test_invalid_coordinates_are_400(client: TestClient, lat: str, lon: str) -> None:
    """NaN, infinite or out-of-range GPS cannot slip past the geofence."""
    data = {"action_type": "sapling", "lat": lat, "lon": lon,
            "client_time": datetime.now(timezone.utc).isoformat()}
    resp = client.post("/actions", data=data, files={"photo": ("p.jpg", jpeg_bytes(3), "image/jpeg")})
    assert resp.status_code in (400, 422), resp.text


def test_huge_pixel_count_is_413(client: TestClient) -> None:
    """A small file that decodes to a giant image (decompression bomb) is refused before decoding."""
    buf = io.BytesIO()
    Image.new("1", (8000, 8000)).save(buf, "PNG")  # ~10 KB on disk, 64 million pixels
    data = {"action_type": "sapling", "lat": settings.LAT, "lon": settings.LON,
            "client_time": datetime.now(timezone.utc).isoformat()}
    resp = client.post("/actions", data=data, files={"photo": ("big.png", buf.getvalue(), "image/png")})
    assert resp.status_code == 413, resp.text


def test_forecast_error_hides_internal_details(client: TestClient, forecast_mod,
                                               monkeypatch: pytest.MonkeyPatch) -> None:
    """Upstream error text (hosts, URLs, proxy errors) is logged, never sent to the browser."""
    def broken(*args, **kwargs):
        raise requests.ConnectionError("HTTPSConnectionPool(host='secret.example', port=443): /v1?key=abc")
    monkeypatch.setattr(forecast_mod, "fetch_hourly", broken)
    resp = client.get("/forecast")
    assert resp.status_code == 503
    assert "secret.example" not in resp.text and "key=abc" not in resp.text


def test_bot_check_required_and_single_use(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """With the bot check on, an upload needs a solved, unused challenge from this server."""
    monkeypatch.setattr(security, "POW_REQUIRED", True)
    monkeypatch.setattr(security, "POW_BITS", 8)
    form = {"action_type": "sapling", "lat": settings.LAT, "lon": settings.LON,
            "client_time": datetime.now(timezone.utc).isoformat()}
    photo = {"photo": ("p.jpg", jpeg_bytes(3), "image/jpeg")}
    missing = client.post("/actions", data=form, files=photo)
    assert missing.status_code == 400 and "bot check" in missing.json()["detail"]
    puzzle = client.get("/challenge").json()
    assert puzzle["required"] is True and puzzle["bits"] == 8
    nonce = security.solve_pow(puzzle["challenge"], puzzle["bits"])
    solved = {**form, "pow_challenge": puzzle["challenge"], "pow_nonce": nonce}
    assert client.post("/actions", data=solved, files=photo).status_code == 200
    reused = client.post("/actions", data=solved, files={"photo": ("p.jpg", jpeg_bytes(4), "image/jpeg")})
    assert reused.status_code == 400 and "already used" in reused.json()["detail"]
    forged = {**form, "pow_challenge": puzzle["challenge"][:-4] + "abcd", "pow_nonce": nonce}
    assert client.post("/actions", data=forged, files=photo).json()["detail"] == "bot check was not issued by this server"


def test_upload_rate_limit_per_user(client: TestClient) -> None:
    """One user can't flood the server: the 13th upload in an hour gets 429."""
    for seed in range(main.ACTIONS_PER_USER_HOUR):
        post_action(client, seed=100 + seed)
    resp = client.post("/actions", data={"action_type": "sapling", "lat": settings.LAT,
                                         "lon": settings.LON, "client_time": datetime.now(timezone.utc).isoformat()},
                       files={"photo": ("p.jpg", jpeg_bytes(999), "image/jpeg")})
    assert resp.status_code == 429


def test_admin_lockout_after_wrong_tokens(client: TestClient) -> None:
    """Five wrong admin tokens lock that IP out, even for the right token, for 15 minutes."""
    for _ in range(staff.ADMIN_MAX_FAILURES):
        assert client.get("/admin/review", headers={"X-Admin-Token": "guess"}).status_code == 401
    assert client.get("/admin/review", headers={"X-Admin-Token": settings.ADMIN_TOKEN}).status_code == 429


def test_my_actions_stats_and_open_data(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """A dumping report shows in the user's history, the impact stats and the GeoJSON/CSV exports."""
    monkeypatch.setattr(verify, "detect", lambda image: [{"name": "bottle", "conf": 0.9, "box": [0, 0, 50, 50]}] * 2)
    report = post_action(client, seed=21, action_type="dumping_report")
    assert report["status"] == "approved"
    mine = client.get("/me/actions").json()
    assert mine[0]["id"] == report["id"] and mine[0]["points"] == 2 and mine[0]["photo_url"].startswith("/uploads/")
    stats = client.get("/stats").json()
    assert stats["hotspots"] == {"reported": 1, "cleaned": 0, "open": 1} and stats["actions"]["approved"] == 1
    assert stats["active_this_week"] == 1 and stats["median_hours_to_clean"] is None
    geo = client.get("/open-data/hotspots.geojson")
    feature = geo.json()["features"][0]
    assert feature["geometry"]["coordinates"] == [settings.LON, settings.LAT] and feature["properties"]["open"] is True
    assert geo.headers["cache-control"] == "public, max-age=30"
    csv_text = client.get("/open-data/hotspots.csv").text
    assert csv_text.splitlines()[0] == ",".join(main.CSV_FIELDS) and len(csv_text.splitlines()) == 2


def test_security_headers(client: TestClient) -> None:
    """Every answer carries the basic security headers."""
    resp = client.get("/health")
    assert resp.headers["x-content-type-options"] == "nosniff" and resp.headers["x-frame-options"] == "DENY"


def test_review_assist_offline_and_weekly_digest(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """Without a Gemini key the review assistant and the weekly digest answer from rules/templates."""
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.setattr(verify, "detect", lambda image: [{"name": "potted plant", "conf": 0.4, "box": [0, 0, 9, 9]}])
    item = post_action(client, seed=31)
    assert item["status"] == "needs_review"
    headers = {"X-Admin-Token": settings.ADMIN_TOKEN}
    advice = client.post(f"/admin/review/{item['id']}/assist", headers=headers).json()
    assert advice["source"] == "offline" and advice["suggestion"] in ("approve", "reject") and "potted plant" in advice["reason"]
    assert client.post(f"/admin/review/{item['id']}/assist").status_code == 403
    digest = client.get("/ai/digest", params={"lang": "hi"}).json()
    assert digest["source"] == "offline" and len(digest["lines"]) == 3 and "हॉटस्पॉट" in digest["lines"][1]


def test_review_assist_uses_gemini_vision_when_key_set(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """With a key, the photo is sent inline and a validated suggestion comes back."""
    from app import genai
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(verify, "detect", lambda image: [{"name": "potted plant", "conf": 0.4, "box": [0, 0, 9, 9]}])
    item = post_action(client, seed=32)
    sent = {}

    def fake_call(system: str, contents: list, want_json: bool, max_tokens: int) -> str:
        sent["parts"] = contents[0]["parts"]
        return '{"suggestion": "approve", "confidence": "medium", "reason": "A small plant in fresh soil.", "red_flags": []}'
    monkeypatch.setattr(genai, "call_gemini", fake_call)
    advice = client.post(f"/admin/review/{item['id']}/assist", headers={"X-Admin-Token": settings.ADMIN_TOKEN}).json()
    assert advice["source"] == "gemini" and advice["suggestion"] == "approve"
    assert any("inline_data" in p for p in sent["parts"])


def test_admin_cookie_session(client: TestClient) -> None:
    """Signing in sets an HttpOnly strict cookie that opens the queue; signing out closes it again."""
    assert client.post("/admin/login", json={"token": "wrong"}).status_code == 401
    assert client.get("/admin/review").status_code == 403
    login = client.post("/admin/login", json={"token": settings.ADMIN_TOKEN})
    cookie = login.headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=strict" in cookie and settings.ADMIN_TOKEN not in cookie
    queue = client.get("/admin/review")
    assert queue.status_code == 200 and queue.headers["cache-control"] == "no-store"
    assert client.post("/admin/logout").status_code == 200
    assert client.get("/admin/review").status_code == 403


def test_admin_session_forged_or_expired(monkeypatch: pytest.MonkeyPatch) -> None:
    """Edited, foreign, malformed and expired session cookies are all refused."""
    good = security.new_admin_session("token")
    assert security.valid_admin_session(good, "token")
    for bad in (None, "", "x", "a.b.c", "9999999999" + good[10:], good[:-1] + "é"):
        assert not security.valid_admin_session(bad, "token")
    assert not security.valid_admin_session(good, "changed-token")
    later = security.time.time() + security.ADMIN_SESSION_S + 1
    monkeypatch.setattr(security.time, "time", lambda: later)
    assert not security.valid_admin_session(good, "token")


def test_admin_off_with_default_token_on_render(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """A deployed server that still has the default token refuses every admin sign-in."""
    monkeypatch.setenv("RENDER", "true")
    monkeypatch.setattr(staff, "settings", type(settings)(ADMIN_TOKEN="change-me"))
    assert client.post("/admin/login", json={"token": "change-me"}).status_code == 503


def test_checking_a_photo_holds_no_database_connection(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """The slow model runs between two short database visits, so a few uploads cannot use up every connection."""
    open_now = []
    real = main.get_conn

    @contextmanager
    def counted():
        with real() as conn:
            open_now.append(1)
            try:
                yield conn
            finally:
                open_now.pop()
    monkeypatch.setattr(main, "get_conn", counted)
    monkeypatch.setattr(verify, "detect", lambda image: PLANT if not open_now else pytest.fail("connection held"))
    assert post_action(client)["status"] == "approved"
