"""Turning two factor login on and off (SPEC §9). It is optional for everyone; the codes are checked in twofactor.py."""
from urllib.parse import quote

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

from app import accounts, audit, keys, twofactor
from app.db import get_conn

router = APIRouter(prefix="/me/2fa")


class PasswordBody(BaseModel):
    """Body of POST /me/2fa/start: the password again, so an unlocked phone is not enough."""

    password: str = Field(max_length=128)


class CodeBody(BaseModel):
    """Body of POST /me/2fa/confirm."""

    code: str = Field(min_length=6, max_length=20)


class OffBody(PasswordBody, CodeBody):
    """Body of POST /me/2fa/off: both the password and a code."""


@router.get("")
def status(request: Request) -> dict:
    """Whether two factor login is on, and how many backup codes are left."""
    user = accounts.current_user(request)
    with get_conn() as conn:
        left = conn.execute("SELECT COUNT(*) FROM backup_codes WHERE user_id = ?", (user["id"],)).fetchone()[0]
    return {"on": user["two_factor"], "codes_left": left}


@router.post("/start")
def start(body: PasswordBody, request: Request) -> dict:
    """Make a key for the authenticator app. Nothing changes at sign-in until a code from the app is confirmed."""
    user = accounts.current_user(request)
    if user["two_factor"]:
        raise HTTPException(409, "Two factor login is already on.")
    accounts.confirm_password(user, body.password, request)
    secret = twofactor.new_secret()
    with get_conn() as conn:
        conn.execute("UPDATE users SET totp_pending = ? WHERE id = ?", (keys.lock(secret), user["id"]))
    label = quote(f"Bio Mantra:{user['username']}")
    return {"secret": secret, "uri": f"otpauth://totp/{label}?secret={secret}&issuer=Bio%20Mantra"}


@router.post("/confirm")
def confirm(body: CodeBody, request: Request) -> dict:
    """Turn it on once the app shows the right code, and return the backup codes."""
    user = accounts.current_user(request)
    with get_conn() as conn:
        secret = conn.execute("SELECT totp_pending FROM users WHERE id = ?", (user["id"],)).fetchone()["totp_pending"]
        if not secret:
            raise HTTPException(409, "Please start again.")
        step = twofactor.matching_step(secret, twofactor.clean(body.code))
        if step is None:
            raise HTTPException(400, "That code is wrong. Check that your phone sets its time automatically, then try the next code.")
        changed = conn.execute("""UPDATE users SET totp_secret = totp_pending, totp_pending = NULL, totp_last = ?
                                  WHERE id = ? AND totp_pending = ?""", (step, user["id"], secret)).rowcount
        if not changed:  # confirmed twice in the same moment
            raise HTTPException(409, "Please start again.")
        audit.add(conn, user["id"], "two_factor_on")
        return {"backup_codes": twofactor.new_backup_codes(conn, user["id"])}


@router.post("/off")
def off(body: OffBody, request: Request) -> dict:
    """Turn it off with the password and a code (a backup code works when the phone is lost)."""
    user = accounts.current_user(request)
    accounts.confirm_password(user, body.password, request)
    with get_conn() as conn:
        twofactor.check_second_step(conn, user["id"], user["username"], body.code)
        twofactor.turn_off(conn, user["id"])
        audit.add(conn, user["id"], "two_factor_off")
    return {"ok": True}
