"""Abuse protection: rate limits, admin lockout and a proof-of-work bot check (no API keys needed)."""
import hashlib
import hmac
import os
import secrets
import time
from collections import deque

from fastapi import Request

_hits: dict[tuple[str, str], deque] = {}
_used_challenges: dict[str, float] = {}

# One random secret per server start. Restarting only invalidates challenges handed out in the last minutes.
_SECRET = secrets.token_bytes(32)
CHALLENGE_TTL_S = 10 * 60
POW_BITS = int(os.getenv("BOT_POW_BITS", "16"))  # ~65k SHA-256 tries on average: well under a second on a phone
POW_REQUIRED = os.getenv("BOT_CHALLENGE", "on") != "off"


def allow(client: str, bucket: str, limit: int, window_s: float = 600.0) -> bool:
    """Sliding-window rate limit per client and bucket (in memory; fine for one small server)."""
    now = time.time()
    hits = _hits.setdefault((client, bucket), deque())
    while hits and now - hits[0] > window_s:
        hits.popleft()
    if len(hits) >= limit:
        return False
    hits.append(now)
    if len(_hits) > 5000:  # forget idle clients so memory stays small
        for key in [k for k, v in _hits.items() if not v][:1000]:
            _hits.pop(key, None)
    return True


def client_ip(request: Request) -> str:
    """Caller IP for rate limiting (Vercel and Render put the visitor's own first in X-Forwarded-For)."""
    forwarded = request.headers.get("x-forwarded-for", "")
    return forwarded.split(",")[0].strip() or (request.client.host if request.client else "unknown")


def recent_count(client: str, bucket: str, window_s: float) -> int:
    """How many hits this client has in the bucket within the window (does not add one)."""
    now = time.time()
    return sum(1 for t in _hits.get((client, bucket), ()) if now - t <= window_s)


LOGIN_WINDOW_S = 15 * 60


def record_failed_login(username: str) -> None:
    """Count one wrong password or code for this name."""
    allow(username, "login_fail", limit=10_000, window_s=LOGIN_WINDOW_S)


def _sign(body: str) -> str:
    """Short HMAC signature so the server can trust a challenge it issued without storing it."""
    return hmac.new(_SECRET, body.encode(), hashlib.sha256).hexdigest()[:32]


def issue_challenge() -> dict:
    """A signed, expiring puzzle: find a nonce so sha256(f"{challenge}:{nonce}") starts with POW_BITS zero bits."""
    body = f"{int(time.time())}.{secrets.token_hex(8)}"
    return {"challenge": f"{body}.{_sign(body)}", "bits": POW_BITS, "required": POW_REQUIRED}


def leading_zero_bits(digest: bytes) -> int:
    """Count the zero bits at the start of a hash."""
    bits = 0
    for byte in digest:
        if byte == 0:
            bits += 8
            continue
        return bits + 8 - byte.bit_length()
    return bits


def check_pow(challenge: str | None, nonce: str | None) -> str | None:
    """None if the proof of work is valid and unused, else the reason it is refused."""
    if not challenge or not nonce:
        return "missing bot check: please update the app"
    try:
        issued, rand, sig = challenge.split(".")
        age = time.time() - int(issued)
    except ValueError:
        return "bot check is malformed"
    if not hmac.compare_digest(sig, _sign(f"{issued}.{rand}")):
        return "bot check was not issued by this server"
    if not 0 <= age <= CHALLENGE_TTL_S:
        return "bot check expired: please try again"
    if challenge in _used_challenges:
        return "bot check was already used"
    if leading_zero_bits(hashlib.sha256(f"{challenge}:{nonce}".encode()).digest()) < POW_BITS:
        return "bot check answer is wrong"
    now = time.time()
    for key in [k for k, t in _used_challenges.items() if now - t > CHALLENGE_TTL_S]:
        _used_challenges.pop(key, None)
    _used_challenges[challenge] = now
    return None


def solve_pow(challenge: str, bits: int) -> str:
    """Brute-force a nonce (used by tests and scripts; the app solves it in the browser)."""
    nonce = 0
    while leading_zero_bits(hashlib.sha256(f"{challenge}:{nonce}".encode()).digest()) < bits:
        nonce += 1
    return str(nonce)


ADMIN_SESSION_S = 8 * 3600  # a reviewer signs in again after one working day


def _sign_session(body: str, admin_token: str) -> str:
    """HMAC keyed by the admin token, so changing ADMIN_TOKEN signs every reviewer out at once."""
    return hmac.new(admin_token.encode(), f"admin-session:{body}".encode(), hashlib.sha256).hexdigest()


def new_admin_session(admin_token: str) -> str:
    """Cookie value for a signed-in reviewer: expiry, random part and signature (never the token itself)."""
    body = f"{int(time.time()) + ADMIN_SESSION_S}.{secrets.token_hex(8)}"
    return f"{body}.{_sign_session(body, admin_token)}"


def valid_admin_session(value: str | None, admin_token: str) -> bool:
    """True if this cookie was signed by us and has not expired."""
    body, _, signature = (value or "").rpartition(".")
    if not body or not hmac.compare_digest(signature.encode(), _sign_session(body, admin_token).encode()):
        return False
    return int(body.split(".")[0]) > time.time()
