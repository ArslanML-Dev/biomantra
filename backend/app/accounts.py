"""Accounts: sign up, sign in, sessions, recovery codes and who may do what (SPEC §9)."""
import hashlib
import os
import re
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Literal

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field, field_validator

from app import audit, scoring, security, twofactor
from app.db import get_conn

router = APIRouter()
SESSION_COOKIE = "biomantra_session"
SESSION_DAYS = 30
RENEW_AFTER = timedelta(days=1)  # a token is swapped for a new one once a day
OLD_TOKEN_LIVES = timedelta(hours=1)  # so a lost answer or a second tab does not sign anyone out
USERNAME = re.compile(r"^[a-z0-9][a-z0-9_.]{2,23}$")
COMMON_PASSWORDS = {"password", "password1", "12345678", "123456789", "1234567890", "qwertyuiop", "biomantra", "11111111"}
MAX_FAILURES_PER_NAME = 8
SIGNUPS_PER_IP_HOUR = 60  # a whole campus can share one address


# 19 MiB, 2 rounds, 1 lane: the OWASP setting that fits a small server.
HASHER = PasswordHasher(time_cost=2, memory_cost=19456, parallelism=1)


def hash_secret(value: str) -> str:
    """Salted Argon2id hash of a password or recovery code."""
    return HASHER.hash(value)


NO_ACCOUNT_HASH = HASHER.hash(secrets.token_hex(16))


def secret_matches(value: str, stored: str | None) -> bool:
    """True if the value has this hash. Without a hash it does the same work, so timing tells nothing."""
    stored = stored or NO_ACCOUNT_HASH
    if stored.startswith("$argon2"):
        try:
            return HASHER.verify(stored, value)
        except (VerificationError, InvalidHashError):
            return False
    salt, _, expected = stored.partition("$")  # scrypt, from before Argon2id; replaced at the next sign-in
    actual = hashlib.scrypt(value.encode(), salt=bytes.fromhex(salt), n=2**14, r=8, p=1).hex()
    return secrets.compare_digest(actual, expected)


def new_recovery_code() -> str:
    """A code the person writes down, e.g. K7QM-2XRD-9FHT, without letters that look alike."""
    letters = "ABCDEFGHJKMNPQRSTVWXYZ23456789"
    return "-".join("".join(secrets.choice(letters) for _ in range(4)) for _ in range(3))


def clean_code(code: str) -> str:
    """The recovery code as it was hashed, however the person typed it."""
    return re.sub(r"[^A-Z0-9]", "", code.upper())


def token_hash(token: str) -> str:
    """What the database keeps of a session token, so a leaked table cannot be used to sign in."""
    return hashlib.sha256(token.encode()).hexdigest()


def check_password(password: str, username: str) -> str:
    """Return the password, or fail with 400 if it is easy to guess."""
    if password.lower() in COMMON_PASSWORDS or password.lower() == username:
        raise HTTPException(400, "Please choose a password that is harder to guess.")
    return password


class Credentials(BaseModel):
    """Body of POST /auth/login. client is "app" in the phone app, which cannot use the website's cookie."""

    username: str = Field(min_length=3, max_length=24)
    password: str = Field(min_length=8, max_length=128)
    client: Literal["web", "app"] = "web"
    second_code: str | None = Field(None, max_length=20)  # only for accounts with two factor login

    @field_validator("username")
    @classmethod
    def lower(cls, value: str) -> str:
        """Usernames do not depend on capital letters."""
        return value.strip().lower()


class SignUp(Credentials):
    """Body of POST /auth/register."""

    name: str = Field(min_length=2, max_length=40)
    institution_id: int
    pow_challenge: str | None = Field(None, max_length=120)
    pow_nonce: str | None = Field(None, max_length=20)


class Recovery(Credentials):
    """Body of POST /auth/recover: the new password and the recovery code."""

    code: str = Field(min_length=8, max_length=40)


PUBLIC_FIELDS = """u.id, u.name, u.username, u.role, u.institution_id, i.name AS institution,
                   u.totp_secret IS NOT NULL AS two_factor"""


def load_user(conn: Any, user_id: int) -> dict:
    """The account as its owner may see it."""
    row = conn.execute(f"""SELECT {PUBLIC_FIELDS} FROM users u JOIN institutions i ON i.id = u.institution_id
                           WHERE u.id = ?""", (user_id,)).fetchone()
    return public_user(row)


def public_user(row: Any) -> dict:
    """A PUBLIC_FIELDS row as a dict; SQLite answers yes or no with 1 or 0."""
    return {**dict(row), "two_factor": bool(row["two_factor"])}


def device_name(request: Request) -> str:
    """A short name for the device list, such as "Chrome on Android". The full browser string is not kept."""
    text = request.headers.get("user-agent", "")
    system = next((name for sign, name in (("Android", "Android"), ("iPhone", "iPhone"), ("iPad", "iPad"), ("Windows", "Windows"),
                                           ("Mac OS", "Mac"), ("Linux", "Linux")) if sign in text), "")
    browser = next((name for sign, name in (("; wv)", "Bio Mantra app"), ("Edg", "Edge"), ("OPR", "Opera"), ("Firefox", "Firefox"),
                                            ("Chrome", "Chrome"), ("Safari", "Safari")) if sign in text), "")
    return f"{browser} on {system}" if browser and system else browser or system or "Unknown device"


def start_session(conn: Any, request: Request, response: Response, user_id: int, client: str) -> dict:
    """Sign the person in: a cookie page scripts cannot read, or a token for the phone app."""
    now = datetime.now(timezone.utc)
    conn.execute("DELETE FROM sessions WHERE expires_at < ?", (now.isoformat(timespec="seconds"),))
    token = secrets.token_urlsafe(32)
    expires = (now + timedelta(days=SESSION_DAYS)).isoformat(timespec="seconds")
    stamp = now.isoformat(timespec="seconds")
    conn.execute("INSERT INTO sessions (token_hash, user_id, expires_at, device, created_at, seen_at) VALUES (?, ?, ?, ?, ?, ?)",
                 (token_hash(token), user_id, expires, device_name(request), stamp, stamp))
    user = load_user(conn, user_id)
    if client == "app":
        return {"user": user, "token": token}
    response.set_cookie(SESSION_COOKIE, token, max_age=SESSION_DAYS * 86400, path="/", httponly=True,
                        samesite="strict", secure=bool(os.getenv("RENDER")))
    return {"user": user}


def request_token(request: Request) -> str | None:
    """The session token from the phone app's header or the website's cookie."""
    scheme, _, token = request.headers.get("authorization", "").partition(" ")
    return token if scheme.lower() == "bearer" and token else request.cookies.get(SESSION_COOKIE)


def current_user(request: Request) -> dict:
    """The signed-in person, or 401. Use as a FastAPI dependency."""
    token = request_token(request)
    if token:
        with get_conn() as conn:
            now = scoring.now_iso()
            row = conn.execute("SELECT user_id, seen_at FROM sessions WHERE token_hash = ? AND expires_at > ?",
                               (token_hash(token), now)).fetchone()
            if row:
                if (row["seen_at"] or "")[:13] != now[:13]:  # once an hour is enough for the device list
                    conn.execute("UPDATE sessions SET seen_at = ? WHERE token_hash = ?", (now, token_hash(token)))
                return load_user(conn, row["user_id"])
    raise HTTPException(401, "Please sign in. On the phone app, install the newest version first.")


def limit_sign_in(request: Request, username: str) -> None:
    """429 after too many wrong passwords for one name, or too many tries from one address."""
    ip = security.client_ip(request)
    if security.recent_count(username, "login_fail", security.LOGIN_WINDOW_S) >= MAX_FAILURES_PER_NAME or \
            not security.allow(ip, "login", limit=120, window_s=security.LOGIN_WINDOW_S):
        raise HTTPException(429, "Too many tries. Please wait 15 minutes.")


def confirm_password(user: dict, password: str, request: Request) -> None:
    """Ask a signed-in person for the password again; 401 if it is wrong."""
    limit_sign_in(request, user["username"])
    with get_conn() as conn:
        stored = conn.execute("SELECT password_hash FROM users WHERE id = ?", (user["id"],)).fetchone()["password_hash"]
    if not secret_matches(password, stored):
        security.record_failed_login(user["username"])
        raise HTTPException(401, security.SIGN_IN_FAILED)


@router.post("/auth/register")
def register(body: SignUp, request: Request, response: Response) -> dict:
    """Create an account and sign in. The recovery code is shown once and only its hash is kept."""
    if not security.allow(security.client_ip(request), "register", SIGNUPS_PER_IP_HOUR, 3600):
        raise HTTPException(429, "Too many new accounts from this network. Please try again later.")
    if security.POW_REQUIRED and (problem := security.check_pow(body.pow_challenge, body.pow_nonce)):
        raise HTTPException(400, problem)
    if not USERNAME.match(body.username):
        raise HTTPException(400, "A username has 3 to 24 letters, numbers, dots or underscores.")
    password = hash_secret(check_password(body.password, body.username))
    name = " ".join(body.name.split())
    if len(name) < 2:
        raise HTTPException(400, "Please enter your name.")
    code = new_recovery_code()
    code_hash = hash_secret(clean_code(code))
    with get_conn() as conn:
        if not conn.execute("SELECT 1 FROM institutions WHERE id = ?", (body.institution_id,)).fetchone():
            raise HTTPException(400, "Please choose your department.")
        row = conn.execute("""INSERT INTO users (name, institution_id, username, password_hash, recovery_hash, role, created_at)
                              VALUES (?, ?, ?, ?, ?, 'member', ?) ON CONFLICT (username) DO NOTHING RETURNING id""",
                           (name, body.institution_id, body.username, password, code_hash, scoring.now_iso())).fetchone()
        if row is None:
            raise HTTPException(409, "That username is taken. Please choose another.")
        audit.add(conn, row["id"], "sign_up", device_name(request))
        return {**start_session(conn, request, response, row["id"], body.client), "recovery_code": code}


@router.post("/auth/login")
def login(body: Credentials, request: Request, response: Response) -> dict:
    """Sign in with a username and password."""
    limit_sign_in(request, body.username)
    with get_conn() as conn:
        row = conn.execute("SELECT id, password_hash FROM users WHERE username = ?", (body.username,)).fetchone()
    if not secret_matches(body.password, row and row["password_hash"]):
        security.record_failed_login(body.username)
        raise HTTPException(401, security.SIGN_IN_FAILED)
    better = None if row["password_hash"].startswith("$argon2") and not HASHER.check_needs_rehash(row["password_hash"]) \
        else hash_secret(body.password)
    with get_conn() as conn:
        twofactor.check_second_step(conn, row["id"], body.username, body.second_code)
        if better:  # an account from before Argon2id
            conn.execute("UPDATE users SET password_hash = ? WHERE id = ? AND password_hash = ?", (better, row["id"], row["password_hash"]))
        audit.add(conn, row["id"], "sign_in", device_name(request))
        return start_session(conn, request, response, row["id"], body.client)


@router.post("/auth/recover")
def recover(body: Recovery, request: Request, response: Response) -> dict:
    """Set a new password with the recovery code. Signs out every device and gives a new code."""
    limit_sign_in(request, body.username)
    with get_conn() as conn:
        row = conn.execute("SELECT id, recovery_hash, recovery_until FROM users WHERE username = ?", (body.username,)).fetchone()
    matches = secret_matches(clean_code(body.code), row and row["recovery_hash"])
    if not matches or (row["recovery_until"] and row["recovery_until"] < scoring.now_iso()):
        security.record_failed_login(body.username)
        raise HTTPException(401, security.SIGN_IN_FAILED)
    password = hash_secret(check_password(body.password, body.username))
    code = new_recovery_code()
    code_hash = hash_secret(clean_code(code))
    with get_conn() as conn:
        twofactor.check_second_step(conn, row["id"], body.username, body.second_code)
        used = conn.execute("UPDATE users SET password_hash = ?, recovery_hash = ?, recovery_until = NULL WHERE id = ? AND recovery_hash = ?",
                            (password, code_hash, row["id"], row["recovery_hash"])).rowcount
        if not used:  # the same code was used a moment ago
            raise HTTPException(401, security.SIGN_IN_FAILED)
        conn.execute("DELETE FROM sessions WHERE user_id = ?", (row["id"],))
        audit.add(conn, row["id"], "password_reset", device_name(request))
        return {**start_session(conn, request, response, row["id"], body.client), "recovery_code": code}


def end_session(response: Response) -> dict:
    """Remove the website's cookie."""
    response.delete_cookie(SESSION_COOKIE, path="/", httponly=True, samesite="strict", secure=bool(os.getenv("RENDER")))
    return {"ok": True}


@router.post("/auth/logout")
def logout(request: Request, response: Response) -> dict:
    """End this device's session."""
    if token := request_token(request):
        with get_conn() as conn:
            conn.execute("DELETE FROM sessions WHERE token_hash = ?", (token_hash(token),))
    return end_session(response)


class DeleteAccount(BaseModel):
    """Body of POST /me/delete: the password again, so an unlocked phone is not enough."""

    password: str = Field(max_length=128)


@router.get("/me")
def me(request: Request, response: Response) -> dict:
    """The signed-in person, or {"user": null} so the website can ask without an error. Renews the session once a day."""
    try:
        user = current_user(request)
    except HTTPException:
        return {"user": None}
    return renew_session(request, response) or {"user": user}


def renew_session(request: Request, response: Response) -> dict | None:
    """Swap a token older than a day for a new one, so a copied token soon stops working. None if it is still new."""
    in_app = request.cookies.get(SESSION_COOKIE) != request_token(request)
    if in_app and request.headers.get("x-app-renew") != "1":
        return None  # app versions before December 2026 would not save the new token
    now = datetime.now(timezone.utc)
    old = token_hash(request_token(request) or "")
    with get_conn() as conn:
        row = conn.execute("SELECT user_id, created_at FROM sessions WHERE token_hash = ?", (old,)).fetchone()
        if row is None or (row["created_at"] or "") > (now - RENEW_AFTER).isoformat(timespec="seconds"):
            return None
        conn.execute("UPDATE sessions SET replaced = 1, expires_at = ? WHERE token_hash = ? AND replaced = 0",
                     ((now + OLD_TOKEN_LIVES).isoformat(timespec="seconds"), old))
        return start_session(conn, request, response, row["user_id"], "app" if in_app else "web")


DEVICE_ID = 16  # the first characters of a token's hash name a device; they cannot be turned back into the token


@router.get("/me/sessions")
def my_devices(request: Request, user: dict = Depends(current_user)) -> list[dict]:
    """Every device where this account is signed in, the newest use first."""
    here = token_hash(request_token(request) or "")
    with get_conn() as conn:
        rows = conn.execute("""SELECT token_hash, device, created_at, seen_at FROM sessions
                               WHERE user_id = ? AND expires_at > ? AND (replaced = 0 OR token_hash = ?)
                               ORDER BY COALESCE(seen_at, '') DESC""", (user["id"], scoring.now_iso(), here)).fetchall()
    return [{"id": r["token_hash"][:DEVICE_ID], "device": r["device"] or "Unknown device", "since": r["created_at"],
             "seen_at": r["seen_at"], "here": r["token_hash"] == here} for r in rows]


class EndDevice(BaseModel):
    """Body of POST /me/sessions/end: one device, or every device except this one."""

    id: str | None = Field(None, pattern=r"^[0-9a-f]{16}$")


@router.post("/me/sessions/end")
def end_devices(body: EndDevice, request: Request, user: dict = Depends(current_user)) -> dict:
    """Sign out another device at once, or all of them."""
    here = token_hash(request_token(request) or "")
    with get_conn() as conn:
        conn.execute("""DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?
                        AND (replaced = 1 OR token_hash LIKE ?)""", (user["id"], here, f"{body.id or ''}%"))
        audit.add(conn, user["id"], "devices_signed_out", body.id or "all others")
    return {"ok": True}


@router.post("/me/delete")
def delete_me(body: DeleteAccount, request: Request, response: Response) -> dict:
    """Delete the account: name, username and passwords go. Checked reports stay, without a name."""
    user = current_user(request)
    confirm_password(user, body.password, request)
    with get_conn() as conn:
        twofactor.turn_off(conn, user["id"])
        audit.add(conn, user["id"], "account_deleted")
        conn.execute("DELETE FROM sessions WHERE user_id = ?", (user["id"],))
        conn.execute("DELETE FROM report_marks WHERE user_id = ?", (user["id"],))
        conn.execute("DELETE FROM drive_people WHERE user_id = ?", (user["id"],))
        conn.execute("""UPDATE users SET name = 'Former member', username = NULL, password_hash = NULL,
                        recovery_hash = NULL, role = 'member' WHERE id = ?""", (user["id"],))
    return end_session(response)
