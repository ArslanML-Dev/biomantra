"""Bio Mantra FastAPI app: forecast, actions, leaderboard, hotspots and admin (SPEC §9)."""
import io
import json
import logging
import math
import os
import secrets
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import AsyncIterator, Literal

from fastapi import FastAPI, File, Form, Header, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from PIL import Image, ImageOps, UnidentifiedImageError
from pydantic import BaseModel, Field, model_validator

from app import genai, scoring, verify
from app.config import settings
from app.db import BACKEND_DIR, get_conn, init_db
from app.forecast import ForecastUnavailable, get_forecast, load_model

logger = logging.getLogger("biomantra")
FORECAST_FAILED = "The forecast is not available right now. Please try again in a few minutes."
UPLOADS_DIR = Path(os.getenv("BIOMANTRA_UPLOADS", BACKEND_DIR / "uploads"))
UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
ACTION_TYPES = set(scoring.POINTS)
MAX_UPLOAD_BYTES = 15 * 1024 * 1024  # a 12 MP phone JPEG at quality 80 is about 3-5 MB
MAX_PIXELS = 30_000_000  # 30 MP; stops a tiny "decompression bomb" file from filling the 512 MB server RAM


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    """Create and seed the database on startup; optionally load both models so the first request is fast."""
    init_db()
    if os.getenv("WARM_MODELS") == "1":  # set in the Docker image; off in tests and local dev
        load_model()
        verify.get_model()
    yield


app = FastAPI(title="Bio Mantra API", lifespan=lifespan)
# No cookies/credentials are used (admin sends a header token), so allowing any origin is safe here;
# this covers the website, capacitor://localhost and http://localhost.
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
app.mount("/uploads", StaticFiles(directory=UPLOADS_DIR), name="uploads")


class ReviewDecision(BaseModel):
    """Body of POST /admin/review/{id}."""

    decision: Literal["approve", "reject"]
    reviewer: str


# allowed range per Open-Meteo weather field (units as the API returns them: °C, %, km/h, degrees, mm)
WEATHER_LIMITS = {"temperature_2m": (-60, 60), "relative_humidity_2m": (0, 100), "wind_speed_10m": (0, 300),
                  "wind_direction_10m": (0, 360), "precipitation": (0, 500)}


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
        try:
            stamps = [datetime.fromisoformat(t) for t in self.time]
        except ValueError as err:
            raise ValueError("time must be ISO 8601 hours") from err
        if any(b - a != timedelta(hours=1) for a, b in zip(stamps, stamps[1:])):
            raise ValueError("time must be consecutive hours")
        return self


class ForecastRequest(BaseModel):
    """Body of POST /forecast."""

    lat: float = Field(settings.LAT, ge=-90, le=90)
    lon: float = Field(settings.LON, ge=-180, le=180)
    lang: Literal["en", "hi"] = "en"
    weather: DeviceWeather


@app.get("/health")
def health() -> dict:
    """Liveness check; also says whether the GenAI features use Gemini or the offline fallback."""
    return {"ok": True, "genai": "gemini" if genai.api_key() else "offline"}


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
    """Same forecast, using weather the phone/browser fetched from Open-Meteo itself.

    Needed on free hosting: Open-Meteo rate-limits the shared outgoing IP of the server.
    """
    try:
        return get_forecast(body.lat, body.lon, body.lang, body.weather.model_dump())
    except Exception as err:  # upstream air-quality failure or unusable weather data; details only in the log
        logger.exception("POST /forecast failed")
        raise HTTPException(503, FORECAST_FAILED) from err


class BriefRequest(BaseModel):
    """Body of POST /ai/brief: the forecast numbers the page shows, and the language."""

    lang: Literal["en", "hi"] = "en"
    facts: genai.Facts


class AskRequest(BaseModel):
    """Body of POST /ai/ask: a question, optional forecast facts and the last few turns."""

    lang: Literal["en", "hi"] = "en"
    question: str = Field(min_length=1, max_length=400)
    facts: genai.Facts | None = None
    history: list[genai.ChatTurn] = Field(default_factory=list, max_length=12)


def client_ip(request: Request) -> str:
    """Caller IP for rate limiting (Render puts the real one first in X-Forwarded-For)."""
    forwarded = request.headers.get("x-forwarded-for", "")
    return forwarded.split(",")[0].strip() or (request.client.host if request.client else "unknown")


@app.post("/ai/brief")
def ai_brief(body: BriefRequest, request: Request) -> dict:
    """Gemini-written daily brief grounded on the forecast (template brief if Gemini is unavailable)."""
    if not genai.allow(client_ip(request), "brief", limit=30):
        raise HTTPException(429, "Too many requests. Please wait a few minutes.")
    return genai.generate_brief(body.facts, body.lang)


@app.post("/ai/ask")
def ai_ask(body: AskRequest, request: Request) -> dict:
    """Answer a question about air quality, eco-actions or the app (offline FAQ if Gemini is unavailable)."""
    if not genai.allow(client_ip(request), "ask", limit=20):
        raise HTTPException(429, "You have asked a lot of questions. Please wait a few minutes.")
    return genai.answer(body.question.strip(), body.facts, body.history, body.lang)


@app.get("/meta")
def meta() -> dict:
    """Users and institutions for the user picker, plus model metrics for the About page."""
    with get_conn() as conn:
        users = conn.execute("""SELECT u.id, u.name, u.institution_id, i.name AS institution
                                FROM users u JOIN institutions i ON i.id = u.institution_id
                                ORDER BY u.id""").fetchall()
        institutions = conn.execute("SELECT id, name FROM institutions ORDER BY id").fetchall()
    return {"users": [dict(r) for r in users], "institutions": [dict(r) for r in institutions],
            "model_metrics": load_model()[2], "location": {"lat": settings.LAT, "lon": settings.LON}}


def parse_client_time(value: str) -> datetime:
    """Parse an ISO 8601 time from the phone; a time without zone is treated as UTC."""
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError as err:
        raise HTTPException(400, "client_time must be ISO 8601") from err
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


async def read_image(upload: UploadFile) -> Image.Image:
    """Read an uploaded file as an upright RGB image, or fail with 400 (not an image) / 413 (too big)."""
    data = await upload.read(MAX_UPLOAD_BYTES + 1)
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, f"photo is larger than {MAX_UPLOAD_BYTES // (1024 * 1024)} MB")
    try:
        image = Image.open(io.BytesIO(data))  # reads only the header, so the size check below is cheap
    except (UnidentifiedImageError, Image.DecompressionBombError) as err:
        raise HTTPException(400, f"{upload.filename or 'file'} is not an image") from err
    if image.width * image.height > MAX_PIXELS:
        raise HTTPException(413, f"photo is larger than {MAX_PIXELS // 1_000_000} megapixels")
    # Phone cameras store sideways pixels plus an EXIF rotation tag; apply it so YOLO sees the photo upright.
    return ImageOps.exif_transpose(image).convert("RGB")


def save_image(image: Image.Image) -> str:
    """Save an image under uploads/ with a UUID name and return the file name."""
    name = f"{uuid.uuid4().hex}.jpg"
    image.save(UPLOADS_DIR / name, "JPEG", quality=90)
    return name


@app.post("/actions")
async def create_action(user_id: int = Form(...), action_type: str = Form(...),
                        lat: float = Form(..., ge=-90, le=90, allow_inf_nan=False),
                        lon: float = Form(..., ge=-180, le=180, allow_inf_nan=False),
                        client_time: str = Form(...), photo: UploadFile = File(...),
                        before_photo: UploadFile | None = File(None)) -> dict:
    """Verify an eco-action photo (fraud gate, then YOLO) and store the result."""
    if action_type not in ACTION_TYPES:
        raise HTTPException(400, f"action_type must be one of {sorted(ACTION_TYPES)}")
    if action_type == "cleanup" and before_photo is None:
        raise HTTPException(400, "cleanup needs a before_photo")
    image = await read_image(photo)
    before_image = await read_image(before_photo) if action_type == "cleanup" else None
    server_now = datetime.now(timezone.utc)
    phash = verify.compute_phash(image)

    with get_conn() as conn:
        if not conn.execute("SELECT 1 FROM users WHERE id = ?", (user_id,)).fetchone():
            raise HTTPException(404, "unknown user_id")
        stored = [r[0] for r in conn.execute("SELECT phash FROM actions").fetchall()]
        reasons = [r for r in (
            verify.check_clock(parse_client_time(client_time), server_now, settings.MAX_CLOCK_SKEW_MIN),
            verify.check_geofence(lat, lon, settings.LAT, settings.LON, settings.GEOFENCE_RADIUS_KM),
            verify.check_duplicate(phash, stored, settings.PHASH_MAX_DISTANCE),
        ) if r]

        detections: list[dict] = []
        confidence = None
        status = "rejected"
        if not reasons:  # AI runs only after the cheap checks pass
            detections = verify.detect(image)
            before = verify.detect(before_image) if before_image else None
            confidence = round(verify.ai_check(action_type, detections, before), 3)
            status, reason = verify.decide(confidence, settings.AUTO_APPROVE, settings.REVIEW_FLOOR)
            reasons.append(reason)

        action_id = conn.execute("""
            INSERT INTO actions (user_id, action_type, photo_path, before_photo_path, lat, lon,
              client_time, server_time, phash, status, reasons, confidence, detections, model_version)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""", (
            user_id, action_type, save_image(image),
            save_image(before_image) if before_image else None, lat, lon, client_time,
            server_now.isoformat(timespec="seconds"), phash, status, json.dumps(reasons),
            confidence, json.dumps(detections), verify.MODEL_VERSION)).lastrowid
        points = scoring.apply_approval(conn, action_id) if status == "approved" else 0
    if status == "approved" and action_type == "sapling":
        reasons.append(scoring.SAPLING_NOTE)
    return {"id": action_id, "status": status, "confidence": confidence, "points": points,
            "reasons": reasons, "detections": detections}


@app.get("/leaderboard")
def get_leaderboard(scope: Literal["users", "institutions"] = "institutions") -> list[dict]:
    """Ranked users or institutions with weekly goal progress."""
    with get_conn() as conn:
        return scoring.leaderboard(conn, scope, datetime.now(timezone.utc))


@app.get("/hotspots")
def hotspots() -> list[dict]:
    """All dumping hotspots; open = not yet cleaned up."""
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM hotspots ORDER BY id").fetchall()
    return [{"id": r["id"], "lat": r["lat"], "lon": r["lon"], "created_at": r["created_at"],
             "open": r["cleaned_action_id"] is None, "cleaned_at": r["cleaned_at"]} for r in rows]


def require_admin(token: str | None) -> None:
    """Reject the request unless the X-Admin-Token header matches ADMIN_TOKEN."""
    if not token or not secrets.compare_digest(token, settings.ADMIN_TOKEN):
        raise HTTPException(401, "invalid admin token")


@app.get("/admin/review")
def review_queue(x_admin_token: str | None = Header(None)) -> list[dict]:
    """Actions waiting for a human reviewer, with photo URLs and detections."""
    require_admin(x_admin_token)
    with get_conn() as conn:
        rows = conn.execute("""SELECT a.*, u.name AS user_name FROM actions a
                               JOIN users u ON u.id = a.user_id
                               WHERE a.status = 'needs_review' ORDER BY a.id""").fetchall()
    return [{"id": r["id"], "user_id": r["user_id"], "user_name": r["user_name"],
             "action_type": r["action_type"], "confidence": r["confidence"],
             "server_time": r["server_time"], "lat": r["lat"], "lon": r["lon"],
             "photo_url": f"/uploads/{r['photo_path']}",
             "before_photo_url": f"/uploads/{r['before_photo_path']}" if r["before_photo_path"] else None,
             "detections": json.loads(r["detections"] or "[]"),
             "reasons": json.loads(r["reasons"])} for r in rows]


@app.post("/admin/review/{action_id}")
def review_action(action_id: int, body: ReviewDecision,
                  x_admin_token: str | None = Header(None)) -> dict:
    """Approve (points given now) or reject an action that needs review."""
    require_admin(x_admin_token)
    with get_conn() as conn:
        row = conn.execute("SELECT status FROM actions WHERE id = ?", (action_id,)).fetchone()
        if row is None:
            raise HTTPException(404, "action not found")
        if row["status"] != "needs_review":
            raise HTTPException(409, f"action is already {row['status']}")
        status = "approved" if body.decision == "approve" else "rejected"
        conn.execute("UPDATE actions SET status = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?",
                     (status, body.reviewer, scoring.now_iso(), action_id))
        points = scoring.apply_approval(conn, action_id) if status == "approved" else 0
    return {"id": action_id, "status": status, "points": points}
