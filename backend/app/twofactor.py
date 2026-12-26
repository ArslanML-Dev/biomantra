"""Optional two factor login: a 6-digit code from any authenticator app (TOTP, RFC 6238) or a one-time backup code."""
import base64
import hashlib
import hmac
import re
import secrets
import struct
import time
from typing import Any

from fastapi import HTTPException

from app import keys, security

STEP_S = 30  # a code is valid for 30 s; one step earlier and later is accepted for phones whose clock is a little off
BACKUP_CODES = 8
CODE_NEEDED = "Enter the 6-digit code from your authenticator app, or one of your backup codes."


def new_secret() -> str:
    """A random 160-bit key in the base32 form authenticator apps read."""
    return base64.b32encode(secrets.token_bytes(20)).decode()


def totp(secret: str, step: int) -> str:
    """The 6-digit code for one 30-second step (RFC 6238 with HMAC-SHA1, which every authenticator app supports)."""
    digest = hmac.new(base64.b32decode(secret), struct.pack(">Q", step), hashlib.sha1).digest()
    start = digest[-1] & 15
    return f"{(int.from_bytes(digest[start:start + 4], 'big') & 0x7FFFFFFF) % 1_000_000:06d}"


def matching_step(stored: str, code: str) -> int | None:
    """The time step this code belongs to, or None if it is wrong or too old. The stored key is encrypted."""
    secret = keys.unlock(stored)
    if secret is None:
        return None
    now = int(time.time()) // STEP_S
    return next((s for s in (now, now - 1, now + 1) if hmac.compare_digest(totp(secret, s), code)), None)


def clean(code: str) -> str:
    """The code without spaces and dashes, in capital letters."""
    return re.sub(r"[^A-Z0-9]", "", code.upper())


def code_hash(user_id: int, code: str) -> str:
    """What the database keeps of a backup code. The codes are long and random, so a fast hash is enough."""
    return hashlib.sha256(f"{user_id}:{clean(code)}".encode()).hexdigest()


def new_backup_codes(conn: Any, user_id: int) -> list[str]:
    """Replace this person's backup codes and return the new ones, e.g. K7QM2-XRD9F; they are shown once."""
    letters = "ABCDEFGHJKMNPQRSTVWXYZ23456789"
    codes = ["-".join("".join(secrets.choice(letters) for _ in range(5)) for _ in range(2)) for _ in range(BACKUP_CODES)]
    conn.execute("DELETE FROM backup_codes WHERE user_id = ?", (user_id,))
    for code in codes:
        conn.execute("INSERT INTO backup_codes (user_id, code_hash) VALUES (?, ?)", (user_id, code_hash(user_id, code)))
    return codes


def use_code(conn: Any, user_id: int, secret: str, code: str) -> bool:
    """True if this is a correct code that was not used before; it cannot be used again."""
    code = clean(code)
    if re.fullmatch(r"[0-9]{6}", code):
        step = matching_step(secret, code)
        return step is not None and conn.execute(
            "UPDATE users SET totp_last = ? WHERE id = ? AND totp_secret = ? AND (totp_last IS NULL OR totp_last < ?)",
            (step, user_id, secret, step)).rowcount == 1
    return conn.execute("DELETE FROM backup_codes WHERE user_id = ? AND code_hash = ?",
                        (user_id, code_hash(user_id, code))).rowcount == 1


def check_second_step(conn: Any, user_id: int, username: str, code: str | None) -> None:
    """Pass if two factor login is off or the code is right; 428 asks for a code, 401 means it was wrong."""
    secret = conn.execute("SELECT totp_secret FROM users WHERE id = ?", (user_id,)).fetchone()["totp_secret"]
    if not secret:
        return
    if not code or not code.strip():
        raise HTTPException(428, CODE_NEEDED)
    if not use_code(conn, user_id, secret, code):
        security.record_failed_login(username)
        raise HTTPException(401, security.SIGN_IN_FAILED)


def turn_off(conn: Any, user_id: int) -> None:
    """Remove the key and the backup codes, so a password is enough again."""
    conn.execute("UPDATE users SET totp_secret = NULL, totp_pending = NULL, totp_last = NULL WHERE id = ?", (user_id,))
    conn.execute("DELETE FROM backup_codes WHERE user_id = ?", (user_id,))
