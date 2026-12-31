"""Bio Mantra FastAPI app: forecast, actions, leaderboard, hotspots and admin (SPEC §9)."""
import csv
import io
import json
import logging
import math
import os
import threading
import time
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, AsyncIterator, Literal

from fastapi import Depends, FastAPI, File, Form, HTTPException, Path as PathParam, Query, Request, Response, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from PIL import Image, ImageOps, UnidentifiedImageError
from pydantic import BaseModel, Field, model_validator

from app import accounts, audit, community, genai, hear, keys, languages, observe, scoring, security, staff, store, twofactor_api, verify
from app.config import settings
from app.db import BACKEND_DIR, EVERYONE, STATES, UNAVAILABLE, close_pool, get_conn, init_db, last_backup, storage_status
from app.forecast import ForecastUnavailable, get_forecast, load_checks, load_model
from app.tongues import Lang

logger = logging.getLogger("biomantra")
FORECAST_FAILED = "The forecast is not available right now. Please try again in a few minutes."
DATABASE_DOWN = "Reports are not available right now. Please try again in a few minutes."
UPLOADS_DIR = Path(os.getenv("BIOMANTRA_UPLOADS", BACKEND_DIR / "uploads"))  # photos from before they moved to the database
MAX_STORED_SIDE = 1600  # px
ACTION_TYPES = set(scoring.POINTS)
MAX_UPLOAD_BYTES = 15 * 1024 * 1024  # a 12 MP phone JPEG at quality 80 is about 3-5 MB
PHOTO_FORMATS = ("JPEG", "PNG", "WEBP")
MAX_PIXELS = 30_000_000  # 30 MP; stops a tiny "decompression bomb" file from filling the 512 MB server RAM


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    """Create and seed the database on startup; optionally load both models so the first request is fast."""
    observe.set_up_logs()
    try:
        init_db()
    except UNAVAILABLE:  # the forecast still works without the database, so start anyway; get_conn() tries again
        logger.exception("database not reachable at startup")
    if os.getenv("WARM_MODELS") == "1":  # set in the Docker image; off in tests and local dev
        load_model()
        verify.get_model()
    yield
    close_pool()


app = FastAPI(title="Bio Mantra API", lifespan=lifespan)
observe.set_up_traces(app)
# Credentials are not allowed cross-origin (the admin cookie only works through the website's own /api path),
# so allowing any origin is safe here;
# this covers the website, capacitor://localhost and http://localhost.
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

# Public read-only lists: browsers and CDNs may reuse them for 30 s, so a crowd opening the map at once
# costs the server one query per 30 s per edge instead of one per person.
CACHEABLE = ("/leaderboard", "/hotspots", "/stats", "/open-data/")
CHANGES_PUBLIC = ("/actions", "/admin/", "/reports/", "/drives/", "/auth/register", "/me/delete")  # these empty the cached lists
SECURITY_HEADERS = {"X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY",
                    "Referrer-Policy": "no-referrer", "Permissions-Policy": "camera=(), geolocation=()",
                    "Content-Security-Policy": "default-src 'none'; img-src 'self'; frame-ancestors 'none'"}


@app.middleware("http")
async def headers(request: Request, call_next):  # noqa: ANN001, ANN201 (Starlette middleware signature)
    """Refuse forged requests, time every answer, and add security headers and short public caching."""
    started = time.perf_counter()
    if security.forged_request(request):
        response: Response = JSONResponse({"detail": "Please send this from the Bio Mantra website."}, status_code=403)
    else:
        try:
            response = await call_next(request)
        except Exception:
            observe.finish(request, 500, started)
            raise
    if request.method == "POST" and response.status_code < 400 and request.url.path.startswith(CHANGES_PUBLIC):
        await run_in_threadpool(store.forget_public)
    response.headers["X-Request-Id"] = observe.finish(request, response.status_code, started)
    for key, value in SECURITY_HEADERS.items():
        if key == "Content-Security-Policy" and request.url.path in ("/docs", "/redoc"):
            continue  # the interactive API docs page loads its own scripts
        response.headers.setdefault(key, value)
    if request.method == "GET" and response.status_code == 200 and request.url.path.startswith(CACHEABLE):
        response.headers["Cache-Control"] = "public, max-age=30"
    if request.url.path.startswith(("/admin", "/auth", "/me")) and request.url.path != "/meta":
        response.headers["Cache-Control"] = "no-store"
    return response


def database_down(_: Request, err: Exception) -> JSONResponse:
    """Answer 503 with a plain message when the database cannot be reached; details only in the log."""
    logger.error("database unavailable", exc_info=err)
    return JSONResponse({"detail": DATABASE_DOWN}, status_code=503)


for error_type in UNAVAILABLE:
    app.add_exception_handler(error_type, database_down)


class ReviewDecision(BaseModel):
    """Body of POST /admin/review/{id}."""

    decision: Literal["approve", "reject"]


# allowed range per Open-Meteo weather field (units as the API returns them: °C, %, km/h, degrees, mm)
WEATHER_LIMITS = {"temperature_2m": (-60, 60), "relative_humidity_2m": (0, 100), "wind_speed_10m": (0, 300),
                  "wind_direction_10m": (0, 360), "precipitation": (0, 500)}


def check_hours(times: list[str]) -> None:
    """Raise ValueError unless the times are ISO 8601 hours, one after another."""
    try:
        stamps = [datetime.fromisoformat(t) for t in times]
    except ValueError as err:
        raise ValueError("time must be ISO 8601 hours") from err
    if any(b - a != timedelta(hours=1) for a, b in zip(stamps, stamps[1:])):
        raise ValueError("time must be consecutive hours")


class DeviceAir(BaseModel):
    """Open-Meteo hourly PM2.5 block fetched by the phone/browser."""

    time: list[str] = Field(min_length=48, max_length=24 * 8)
    pm2_5: list[float | None]

    @model_validator(mode="after")
    def check_values(self) -> "DeviceAir":
        """One plausible value per hour."""
        if len(self.pm2_5) != len(self.time):
            raise ValueError("pm2_5 must have one value per time")
        if any(v is not None and not (math.isfinite(v) and 0 <= v <= 2000) for v in self.pm2_5):
            raise ValueError("pm2_5 has a value outside 0..2000")
        check_hours(self.time)
        return self


class DeviceWeather(BaseModel):
    """Open-Meteo hourly weather block fetched by the phone/browser (same request the server would make)."""

    time: list[str] = Field(min_length=48, max_length=24 * 8)
    temperature_2m: list[float | None]
    relative_humidity_2m: list[float | None]
    wind_speed_10m: list[float | None]
    wind_direction_10m: list[float | None]
    precipitation: list[float | None]

    @model_validator(mode="after")
    def check_values(self) -> "DeviceWeather":
        """Same length as `time`, plausible finite values, and strictly increasing hourly timestamps."""
        for name, (low, high) in WEATHER_LIMITS.items():
            values = getattr(self, name)
            if len(values) != len(self.time):
                raise ValueError(f"{name} must have one value per time")
            if any(v is not None and not (math.isfinite(v) and low <= v <= high) for v in values):
                raise ValueError(f"{name} has a value outside {low}..{high}")
        check_hours(self.time)
        return self


class ForecastRequest(BaseModel):
    """Body of POST /forecast."""

    lat: float = Field(settings.LAT, ge=-90, le=90)
    lon: float = Field(settings.LON, ge=-180, le=180)
    lang: Literal["en", "hi"] = "en"
    weather: DeviceWeather
    air: DeviceAir | None = None  # app versions before December 2026 do not send it


@app.get("/health")
def health() -> dict:
    """Liveness check; also says if reports are stored permanently and if GenAI uses Gemini or the fallback."""
    return {"ok": True, "storage": storage_status(), "genai": "gemini" if genai.api_key() else "offline",
            "cache": store.status(), "encrypted": bool(keys.DATA_KEY), "last_backup": last_backup(), "version": os.getenv("RENDER_GIT_COMMIT", "local")[:7]}


@app.get("/forecast")
def forecast(lat: float = settings.LAT, lon: float = settings.LON,
             lang: str = Query("en", pattern="^(en|hi)$")) -> dict:
    """Tomorrow's PM2.5 forecast with category, SHAP reason and tip."""
    try:
        return get_forecast(lat, lon, lang)
    except ForecastUnavailable as err:  # Open-Meteo refused and no server-made forecast from the last 6 h
        raise HTTPException(503, str(err)) from err
    except Exception as err:  # any other network or upstream API failure; details only in the server log
        logger.exception("GET /forecast failed")
        raise HTTPException(503, FORECAST_FAILED) from err


@app.post("/forecast")
def forecast_with_device_weather(body: ForecastRequest) -> dict:
    """Same forecast, using weather and PM2.5 the phone/browser fetched from Open-Meteo itself.

    Needed on free hosting: Open-Meteo rate-limits the shared outgoing IP of the server.
    """
    try:
        return get_forecast(body.lat, body.lon, body.lang, body.weather.model_dump(),
                            body.air.model_dump() if body.air else None)
    except Exception as err:  # upstream air-quality failure or unusable weather data; details only in the log
        logger.exception("POST /forecast failed")
        raise HTTPException(503, FORECAST_FAILED) from err


class BriefRequest(BaseModel):
    """Body of POST /ai/brief: the forecast numbers the page shows, and the language."""

    lang: Lang = "en"
    facts: genai.Facts


class AskRequest(BaseModel):
    """Body of POST /ai/ask: a question, optional forecast facts and the last few turns."""

    lang: Lang = "en"
    question: str = Field(min_length=1, max_length=400)
    facts: genai.Facts | None = None
    history: list[genai.ChatTurn] = Field(default_factory=list, max_length=12)


@app.post("/ai/brief")
def ai_brief(body: BriefRequest, request: Request) -> dict:
    """Gemini-written daily brief grounded on the forecast (template brief if Gemini is unavailable)."""
    if not genai.allow(security.client_ip(request), "brief", limit=30):
        raise HTTPException(429, "Too many requests. Please wait a few minutes.")
    return genai.generate_brief(body.facts, body.lang)


@app.post("/ai/ask")
def ai_ask(body: AskRequest, request: Request) -> dict:
    """Answer a question about air quality, eco-actions or the app (offline FAQ if Gemini is unavailable)."""
    if not genai.allow(security.client_ip(request), "ask", limit=20):
        raise HTTPException(429, "You have asked a lot of questions. Please wait a few minutes.")
    return genai.answer(body.question.strip(), body.facts, body.history, body.lang)


class PlainRequest(BaseModel):
    """Body of POST /ai/plain: a few hard lines from a report, the news or a notice."""

    lang: Lang = "en"
    text: str = Field(min_length=12, max_length=1200)


@app.post("/ai/plain")
def ai_plain(body: PlainRequest, request: Request) -> dict:
    """What an expert's words mean for an ordinary person. There is no stand-in answer: 503 when the AI can't be reached."""
    if not genai.allow(security.client_ip(request), "plain", limit=20):
        raise HTTPException(429, "You have asked a lot of questions. Please wait a few minutes.")
    try:
        return genai.plain(body.text.strip(), body.lang)
    except genai.GeminiError as err:
        raise HTTPException(503, "The AI is busy right now. Please try again in a minute.") from err


@app.get("/meta")
def meta() -> dict:
    """States for the sign-up form, plus model metrics for the About page."""
    with get_conn() as conn:
        rows = conn.execute("SELECT id, name FROM institutions ORDER BY name").fetchall()
    institutions = [r for r in rows if r["name"] in (*STATES, EVERYONE)]  # the college departments of the first version stay for their members only
    return {"institutions": [dict(r) for r in institutions],
            "model_metrics": load_model()[2], "checks": load_checks(), "location": {"lat": settings.LAT, "lon": settings.LON}}


def parse_client_time(value: str) -> datetime:
    """Parse an ISO 8601 time from the phone; a time without zone is treated as UTC."""
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError as err:
        raise HTTPException(400, "client_time must be ISO 8601") from err
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


def read_image(upload: UploadFile) -> Image.Image:
    """Read an uploaded file as an upright RGB image, or fail with 400 (not an image) / 413 (too big)."""
    data = upload.file.read(MAX_UPLOAD_BYTES + 1)
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, f"photo is larger than {MAX_UPLOAD_BYTES // (1024 * 1024)} MB")
    try:
        image = Image.open(io.BytesIO(data), formats=PHOTO_FORMATS)  # looks at the content, not the name; reads only the header
    except (UnidentifiedImageError, Image.DecompressionBombError) as err:
        raise HTTPException(400, "Please send a JPEG, PNG or WebP photo.") from err
    if image.width * image.height > MAX_PIXELS:
        raise HTTPException(413, f"photo is larger than {MAX_PIXELS // 1_000_000} megapixels")
    # Phone cameras store sideways pixels plus an EXIF rotation tag; apply it so YOLO sees the photo upright.
    return ImageOps.exif_transpose(image).convert("RGB")


def save_image(conn: Any, image: Image.Image) -> str:
    """Store a photo in the database under a random name and return the name."""
    name = f"{uuid.uuid4().hex}.webp"
    small = image.copy()
    small.thumbnail((MAX_STORED_SIDE, MAX_STORED_SIDE))
    out = io.BytesIO()
    small.save(out, "WEBP", quality=80, method=4)
    conn.execute("INSERT INTO photos (name, data, created_at) VALUES (?, ?, ?)",
                 (name, out.getvalue(), scoring.now_iso()))
    return name


def load_photo(name: str) -> bytes:
    """A stored photo by name, or 404."""
    with get_conn() as conn:
        row = conn.execute("SELECT data FROM photos WHERE name = ?", (name,)).fetchone()
    if row is not None:
        return bytes(row["data"])
    if (UPLOADS_DIR / name).is_file():
        return (UPLOADS_DIR / name).read_bytes()
    raise HTTPException(404, "photo not found")


def photo_is_public(name: str) -> bool:
    """True for photos of approved actions. Waiting, refused and taken-down photos need a signed link."""
    with get_conn() as conn:
        return conn.execute("""SELECT 1 FROM actions WHERE status = 'approved' AND (photo_path = ? OR before_photo_path = ?) LIMIT 1""",
                            (name, name)).fetchone() is not None


SMALL_SIDE = 480  # px; for lists


@app.get("/uploads/{name}")
def photo_file(name: str = PathParam(pattern=r"^[0-9a-f]{32}\.(jpg|webp)$"), e: int | None = None,
               s: str | None = Query(None, max_length=64), small: bool = False) -> Response:
    """One report photo: public once its action is approved, otherwise only through a signed link that expires."""
    signed = keys.photo_link_ok(name, e, s)
    if not signed and not photo_is_public(name):
        raise HTTPException(404, "photo not found")
    data = load_photo(name)
    if small:
        image = Image.open(io.BytesIO(data)).convert("RGB")
        image.thumbnail((SMALL_SIDE, SMALL_SIDE))
        out = io.BytesIO()
        image.save(out, "WEBP", quality=75)
        data = out.getvalue()
    kind = "image/webp" if small or name.endswith(".webp") else "image/jpeg"
    return Response(data, media_type=kind, headers={"Cache-Control": "private, max-age=3600" if signed else "public, max-age=604800"})


@app.get("/challenge")
def challenge(request: Request) -> dict:
    """A fresh proof-of-work puzzle; the app solves it before each upload (cheap for people, costly for bots)."""
    if not security.allow(security.client_ip(request), "challenge", limit=60):
        raise HTTPException(429, "Too many requests. Please wait a few minutes.")
    return security.issue_challenge()


ACTIONS_PER_IP_HOUR = 200  # a whole college or village can share one address; each person has their own limit
ACTIONS_PER_USER_HOUR = 12


def open_report(report_id: int) -> Any:
    """The report a clean-up photo is for, or 409 if it is not waiting any more."""
    with get_conn() as conn:
        spot = conn.execute("""SELECT h.id, h.lat, h.lon, h.kind, a.photo_path FROM hotspots h JOIN actions a ON a.id = h.action_id
                               WHERE h.id = ? AND h.cleaned_action_id IS NULL AND h.removed_at IS NULL""",
                            (report_id,)).fetchone()
    if spot is None:
        raise HTTPException(409, "This report is already closed.")
    return spot


PHOTO_SLOTS = threading.BoundedSemaphore(2)  # photos opened and checked at the same time; more would not fit in 512 MB
PHOTO_WAIT_S = 25


def earlier_result(user_id: int, send_key: str) -> dict | None:
    """The answer already given for this send_key, or None."""
    with get_conn() as conn:
        r = conn.execute("""SELECT id, status, confidence, points, reasons, detections FROM actions
                            WHERE user_id = ? AND send_key = ?""", (user_id, send_key)).fetchone()
    return {**dict(r), "reasons": json.loads(r["reasons"]), "detections": json.loads(r["detections"] or "[]")} if r else None


@app.post("/actions")
def create_action(request: Request, user: dict = Depends(accounts.current_user),
                  action_type: str = Form(...),
                  lat: float = Form(..., ge=-90, le=90, allow_inf_nan=False),
                  lon: float = Form(..., ge=-180, le=180, allow_inf_nan=False),
                  client_time: str = Form(..., max_length=40), photo: UploadFile = File(...),
                  before_photo: UploadFile | None = File(None),
                  place: str = Form("", max_length=60), report_id: int | None = Form(None),
                  report_kind: Literal["waste", "smoke", "water", "drain", "tree"] = Form("waste"),
                  pow_challenge: str | None = Form(None, max_length=120),
                  pow_nonce: str | None = Form(None, max_length=20),
                  send_key: str | None = Form(None, pattern=r"^[A-Za-z0-9-]{16,64}$")) -> dict:
    """Verify a photo (rate limit, bot check, fraud gate, then YOLO) and store the result.

    The photo model only knows litter, so a person decides about every other kind of report, and about the proof that it is solved.
    A clean-up of a known report (report_id) is compared with that report's own photo.
    send_key is the same when the app repeats a send whose answer got lost: the first result is returned again.
    """
    user_id = user["id"]
    if send_key and (earlier := earlier_result(user_id, send_key)):
        return earlier
    if not security.allow(security.client_ip(request), "actions", ACTIONS_PER_IP_HOUR, 3600) or \
            not security.allow(f"user:{user_id}", "actions", ACTIONS_PER_USER_HOUR, 3600):
        raise HTTPException(429, "Too many uploads in the last hour. Please try again later.")
    if security.POW_REQUIRED and (problem := security.check_pow(pow_challenge, pow_nonce)):
        raise HTTPException(400, problem)
    if action_type not in ACTION_TYPES:
        raise HTTPException(400, f"action_type must be one of {sorted(ACTION_TYPES)}")
    spot = open_report(report_id) if action_type == "cleanup" and report_id is not None else None
    if action_type == "cleanup" and before_photo is None and spot is None:
        raise HTTPException(400, "cleanup needs a before_photo")
    by_person = (action_type == "dumping_report" and report_kind != "waste") or (spot is not None and spot["kind"] != "waste")
    if not PHOTO_SLOTS.acquire(timeout=PHOTO_WAIT_S):  # say so instead of piling up work until the server falls over
        raise HTTPException(503, "Many photos are being checked right now. Please send it again in a minute.", {"Retry-After": "60"})
    try:
        image = read_image(photo)
        before_image = None
        if action_type == "cleanup":
            before_image = read_image(before_photo) if spot is None else Image.open(io.BytesIO(load_photo(spot["photo_path"])))
        server_now = datetime.now(timezone.utc)
        phash = verify.compute_phash(image)

        with get_conn() as conn:
            stored = [r[0] for r in conn.execute("SELECT phash FROM actions").fetchall()]
        reasons = [r for r in (
            verify.check_clock(parse_client_time(client_time), server_now, settings.MAX_CLOCK_SKEW_MIN),
            verify.check_in_india(lat, lon),
            verify.check_duplicate(phash, stored, settings.PHASH_MAX_DISTANCE),
            verify.check_near(lat, lon, spot["lat"], spot["lon"], scoring.HOTSPOT_CLOSE_KM) if spot else None,
        ) if r]

        detections: list[dict] = []
        confidence = None
        status = "rejected"
        if not reasons and by_person:
            status = "needs_review"
            reasons.append(verify.REASON_PERSON)
        elif not reasons:  # AI runs only after the cheap checks pass, and without holding a database connection
            detections = verify.detect(image)
            before = verify.detect(before_image) if before_image else None
            confidence = round(verify.ai_check(action_type, detections, before), 3)
            status, reason = verify.decide(confidence, settings.AUTO_APPROVE, settings.REVIEW_FLOOR)
            reasons.append(reason)
    finally:
        PHOTO_SLOTS.release()

    with get_conn() as conn:
        saved = conn.execute("""
            INSERT INTO actions (user_id, action_type, photo_path, before_photo_path, lat, lon,
              client_time, server_time, phash, status, reasons, confidence, detections, model_version, place, hotspot_id, send_key, report_kind)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING id""", (
            user_id, action_type, save_image(conn, image),
            spot["photo_path"] if spot else save_image(conn, before_image) if before_image else None, lat, lon, client_time,
            server_now.isoformat(timespec="seconds"), phash, status, json.dumps(reasons),
            confidence, json.dumps(detections), verify.MODEL_VERSION, " ".join(place.split()) or None,
            spot["id"] if spot else None, send_key,
            report_kind if action_type == "dumping_report" else None)).fetchone()
        if saved is None:  # the same send arrived twice in one moment
            raise HTTPException(409, "This photo is already being saved. Please try again.")
        action_id = saved["id"]
        points = scoring.apply_approval(conn, action_id) if status == "approved" else 0
    if status == "approved" and action_type == "sapling":
        reasons.append(scoring.SAPLING_NOTE)
    return {"id": action_id, "status": status, "confidence": confidence, "points": points,
            "reasons": reasons, "detections": detections}


@app.get("/leaderboard")
def get_leaderboard(scope: Literal["users", "institutions"] = "institutions") -> list[dict]:
    """Ranked users or institutions with weekly goal progress."""
    def make() -> list[dict]:
        with get_conn() as conn:
            return scoring.leaderboard(conn, scope, datetime.now(timezone.utc))
    return store.cached_public(f"leaderboard:{scope}", make)


def hotspot_rows() -> list[dict]:
    """Every report with its steps and photos; open = not yet proven clean."""
    def make() -> list[dict]:
        with get_conn() as conn:
            return scoring.report_rows(conn)
    return store.cached_public("hotspots", make)


@app.get("/hotspots")
def hotspots(after: int = Query(0, ge=0), limit: int | None = Query(None, ge=1, le=500)) -> list[dict]:
    """All dumping hotspots, or a page of them: after = the last id already received. open = not yet cleaned up."""
    return [h for h in hotspot_rows() if h["id"] > after][:limit]


@app.get("/open-data/hotspots.geojson")
def hotspots_geojson() -> dict:
    """Hotspots as GeoJSON, so a city office or researcher can load them into any map tool."""
    features = [{"type": "Feature", "geometry": {"type": "Point", "coordinates": [h["lon"], h["lat"]]},
                 "properties": {k: v for k, v in h.items() if k not in ("lat", "lon")}} for h in hotspot_rows()]
    return {"type": "FeatureCollection", "features": features,
            "license": "CC BY 4.0, Bio Mantra community data (verified reports)"}


CSV_FIELDS = ["id", "kind", "place", "lat", "lon", "created_at", "assigned_to", "assigned_at", "fixed_at", "open", "cleaned_at",
              "seen", "photo_url", "proof_url"]


def sheet_safe(value: Any) -> Any:
    """Stop typed text such as =HYPERLINK(...) from running as a formula in a spreadsheet."""
    return f"'{value}" if isinstance(value, str) and value[:1] in ("=", "+", "-", "@") else value


@app.get("/open-data/hotspots.csv")
def hotspots_csv() -> Response:
    """Hotspots as a CSV file for spreadsheets."""
    out = io.StringIO()
    writer = csv.DictWriter(out, fieldnames=CSV_FIELDS, extrasaction="ignore")
    writer.writeheader()
    writer.writerows({k: sheet_safe(v) for k, v in row.items()} for row in hotspot_rows())
    return Response(out.getvalue(), media_type="text/csv",
                    headers={"Content-Disposition": "attachment; filename=biomantra_hotspots.csv"})


@app.get("/me/actions")
def my_actions(user: dict = Depends(accounts.current_user), limit: int = Query(30, ge=1, le=100),
               before: int | None = Query(None, ge=1)) -> list[dict]:
    """The signed-in person's own photos with status, reasons and points, newest first; before = the last id already shown."""
    with get_conn() as conn:
        rows = conn.execute("""SELECT a.id, a.action_type, a.status, a.points, a.confidence, a.reasons, a.server_time,
                                      a.photo_path, a.place, a.report_kind, h.id AS report_id
                               FROM actions a LEFT JOIN hotspots h ON h.action_id = a.id AND h.removed_at IS NULL
                               WHERE a.user_id = ? AND a.id < ? ORDER BY a.id DESC LIMIT ?""",
                            (user["id"], before or 2**31 - 1, limit)).fetchall()
    return [{"id": r["id"], "action_type": r["action_type"], "status": r["status"], "points": r["points"],
             "confidence": r["confidence"], "reasons": json.loads(r["reasons"]), "server_time": r["server_time"],
             "place": r["place"], "report_kind": r["report_kind"], "report_id": r["report_id"],
             "photo_url": keys.photo_link(r["photo_path"])} for r in rows]


class ExplainEnvRequest(BaseModel):
    """Body of POST /ai/explain-env."""

    lang: Lang = "en"
    facts: genai.EnvFacts


@app.post("/ai/explain-env")
def ai_explain_env(body: ExplainEnvRequest, request: Request) -> dict:
    """Plain-language explanation of all pollutants, UV and heat (Gemini, or rules offline)."""
    if not security.allow(security.client_ip(request), "explain", limit=20):
        raise HTTPException(429, "Too many requests. Please wait a few minutes.")
    return genai.explain_env(body.facts, body.lang)


@app.get("/ai/digest")
def ai_digest(request: Request, lang: Lang = "en") -> dict:
    """Weekly campus digest written from /stats (Gemini, cached per day; template offline)."""
    if not security.allow(security.client_ip(request), "digest", limit=30):
        raise HTTPException(429, "Too many requests. Please wait a few minutes.")
    now = datetime.now(timezone.utc)
    with get_conn() as conn:
        numbers = scoring.impact_stats(conn, now)
        board = scoring.leaderboard(conn, "institutions", now)
    top = board[0]["name"] if board and board[0]["points_week"] > 0 else None
    return genai.weekly_digest(numbers, top, lang)


@app.get("/stats")
def stats() -> dict:
    """Campus impact numbers: verified actions, hotspots opened/closed and how fast spots get cleaned."""
    def make() -> dict:
        with get_conn() as conn:
            return scoring.impact_stats(conn, datetime.now(timezone.utc))
    return store.cached_public("stats", make)


@app.get("/admin/review", dependencies=[Depends(staff.require_staff)])
def review_queue() -> list[dict]:
    """The 60 oldest actions waiting for a human reviewer, with photo URLs and detections."""
    with get_conn() as conn:
        rows = conn.execute("""SELECT a.*, u.name AS user_name, h.kind AS spot_kind FROM actions a
                               JOIN users u ON u.id = a.user_id LEFT JOIN hotspots h ON h.id = a.hotspot_id
                               WHERE a.status = 'needs_review' ORDER BY a.id LIMIT 60""").fetchall()
    return [{"id": r["id"], "user_id": r["user_id"], "user_name": r["user_name"],
             "action_type": r["action_type"], "confidence": r["confidence"],
             "server_time": r["server_time"], "lat": r["lat"], "lon": r["lon"],
             "place": r["place"], "report_kind": r["report_kind"] or r["spot_kind"], "report_id": r["hotspot_id"],
             "photo_url": keys.photo_link(r["photo_path"]),
             "before_photo_url": keys.photo_link(r["before_photo_path"]) if r["before_photo_path"] else None,
             "detections": json.loads(r["detections"] or "[]"),
             "reasons": json.loads(r["reasons"])} for r in rows]


@app.post("/admin/review/{action_id}/assist", dependencies=[Depends(staff.require_staff)])
def review_assist(action_id: int) -> dict:
    """AI second opinion (Gemini vision, or rules offline) on one action waiting for review."""
    with get_conn() as conn:
        row = conn.execute("""SELECT a.*, h.kind AS spot_kind FROM actions a LEFT JOIN hotspots h ON h.id = a.hotspot_id
                              WHERE a.id = ?""", (action_id,)).fetchone()
    if row is None:
        raise HTTPException(404, "action not found")
    before = load_photo(row["before_photo_path"]) if row["before_photo_path"] else None
    advice = genai.review_assist(row["action_type"], row["confidence"], json.loads(row["detections"] or "[]"),
                               load_photo(row["photo_path"]), before, row["report_kind"] or row["spot_kind"])
    if advice is None:
        raise HTTPException(503, "The photo model only knows litter. Please look at the photo yourself.")
    return advice


@app.post("/admin/review/{action_id}")
def review_action(action_id: int, body: ReviewDecision, actor: dict = Depends(staff.require_staff)) -> dict:
    """Approve (points given now) or reject an action that needs review."""
    with get_conn() as conn:
        row = conn.execute("SELECT status, user_id FROM actions WHERE id = ?", (action_id,)).fetchone()
        if row is None:
            raise HTTPException(404, "action not found")
        if row["user_id"] == actor["id"]:
            raise HTTPException(403, "Someone else has to check your own photo.")
        if row["status"] != "needs_review":
            raise HTTPException(409, f"action is already {row['status']}")
        status = "approved" if body.decision == "approve" else "rejected"
        changed = conn.execute("""UPDATE actions SET status = ?, reviewed_by = ?, reviewed_at = ?
                                  WHERE id = ? AND status = 'needs_review'""",
                               (status, actor["name"], scoring.now_iso(), action_id)).rowcount
        if not changed:  # another reviewer decided in the same moment
            raise HTTPException(409, "action was just reviewed by someone else")
        points = scoring.apply_approval(conn, action_id) if status == "approved" else 0
        audit.add(conn, actor["id"], f"photo_{status}", f"action {action_id}")
    return {"id": action_id, "status": status, "points": points}


app.include_router(accounts.router)
app.include_router(twofactor_api.router)
app.include_router(staff.router)
app.include_router(community.router)
app.include_router(languages.router)
app.include_router(hear.router)
