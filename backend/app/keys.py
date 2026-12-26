"""Encryption of the few secrets we must be able to read back, and signatures for links that expire."""
import base64
import hashlib
import hmac
import os
import secrets
import time

from cryptography.fernet import Fernet, InvalidToken

from app.config import settings

DATA_KEY = os.getenv("DATA_KEY", "")  # made by Render; without it (laptop demo) values are stored as they are
MARK = "enc1:"
LINK_HOUR = 3600


def derive(purpose: str, base: str | None = None) -> bytes:
    """A separate 32-byte key for each purpose, so one use never weakens another."""
    root = base or DATA_KEY or settings.ADMIN_TOKEN
    return hmac.new(root.encode(), purpose.encode(), hashlib.sha256).digest()


def _box() -> Fernet:
    return Fernet(base64.urlsafe_b64encode(derive("fields", DATA_KEY)))


def lock(value: str) -> str:
    """Encrypt a value for the database (AES with an integrity check)."""
    return MARK + _box().encrypt(value.encode()).decode() if DATA_KEY else value


def unlock(stored: str) -> str | None:
    """The value again, or None if it was encrypted with another key. Values from before encryption still work."""
    if not stored.startswith(MARK):
        return stored
    try:
        return _box().decrypt(stored[len(MARK):].encode()).decode() if DATA_KEY else None
    except InvalidToken:
        return None


def _photo_signature(name: str, expires: int) -> str:
    return hmac.new(derive("photo-link"), f"{name}:{expires}".encode(), hashlib.sha256).hexdigest()[:32]


def photo_link(name: str) -> str:
    """A link to a private photo that stops working after 1 to 2 hours (the same all hour, so browsers can reuse it)."""
    expires = (int(time.time()) // LINK_HOUR + 2) * LINK_HOUR
    return f"/uploads/{name}?e={expires}&s={_photo_signature(name, expires)}"


def photo_link_ok(name: str, expires: int | None, signature: str | None) -> bool:
    """True for a link we signed that has not expired."""
    return bool(expires and signature and expires > time.time()
                and secrets.compare_digest(signature.encode(), _photo_signature(name, expires).encode()))
