"""Staff work: who counts as staff, following a report until it is fixed, and giving people roles (SPEC §9)."""
import os
import secrets
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, Response
from pydantic import BaseModel, Field

from app import accounts, audit, observe, outbound, scoring, security, store, twofactor
from app.config import settings
from app.db import get_conn

router = APIRouter(prefix="/admin")
ADMIN_COOKIE = "biomantra_admin"
ADMIN_MAX_FAILURES = 5
ADMIN_MAX_FAILURES_ALL = 60  # from every address together, because a forwarded address can be faked
ADMIN_LOCK_S = 15 * 60
TWO_FACTOR_REQUIRED = os.getenv("STAFF_TWO_FACTOR", "on") != "off"  # a stolen password alone must not open the staff page
PAGE = 50
RESET_HOURS = 24  # how long a reset link from an admin works


def check_admin_token(token: str | None, request: Request) -> None:
    """Reject the request unless the token matches ADMIN_TOKEN; lock an IP out after 5 wrong tries."""
    if os.getenv("RENDER") and settings.ADMIN_TOKEN == "change-me":
        raise HTTPException(503, "Admin is off until ADMIN_TOKEN is set on the server.")
    ip = security.client_ip(request)
    if security.recent_count(ip, "admin_fail", ADMIN_LOCK_S) >= ADMIN_MAX_FAILURES or \
            security.recent_count("*", "admin_fail", ADMIN_LOCK_S) >= ADMIN_MAX_FAILURES_ALL:
        raise HTTPException(429, "Too many wrong admin tokens. Try again in 15 minutes.")
    if not token or not secrets.compare_digest(token.encode(), settings.ADMIN_TOKEN.encode()):
        for client in (ip, "*"):
            security.allow(client, "admin_fail", limit=10_000, window_s=ADMIN_LOCK_S)  # records one failure
        raise HTTPException(401, "invalid admin token")


def require_staff(request: Request, x_admin_token: str | None = Header(None)) -> dict:
    """The person doing staff work: a staff or admin account, or the owner with ADMIN_TOKEN (id None)."""
    owner = {"id": None, "name": "Owner", "role": "admin"}
    if x_admin_token is not None:
        check_admin_token(x_admin_token, request)
        return owner
    if security.valid_admin_session(request.cookies.get(ADMIN_COOKIE), settings.ADMIN_TOKEN):
        return owner
    user = accounts.current_user(request)
    if user["role"] not in ("staff", "admin"):
        raise HTTPException(403, "This page is for campus staff.")
    if TWO_FACTOR_REQUIRED and not user["two_factor"]:
        raise HTTPException(403, "Turn on two factor login on your account page first. Staff pages need it.")
    return user


def require_admin(actor: dict = Depends(require_staff)) -> dict:
    """Only an admin may give people roles."""
    if actor["role"] != "admin":
        raise HTTPException(403, "Only an admin can do this.")
    return actor


class AdminLogin(BaseModel):
    """Body of POST /admin/login."""

    token: str = Field(min_length=1, max_length=200)


@router.post("/login")
def admin_login(body: AdminLogin, request: Request, response: Response) -> dict:
    """Swap the admin token for an 8-hour cookie that page scripts cannot read."""
    check_admin_token(body.token, request)
    with get_conn() as conn:
        audit.add(conn, None, "owner_sign_in", accounts.device_name(request))
    # The website calls this through its own address (/api/admin/...), so the cookie is first-party.
    response.set_cookie(ADMIN_COOKIE, security.new_admin_session(settings.ADMIN_TOKEN),
                        max_age=security.ADMIN_SESSION_S, path="/", httponly=True, samesite="strict",
                        secure=bool(os.getenv("RENDER")))
    return {"ok": True}


@router.post("/logout")
def admin_logout(response: Response) -> dict:
    """Remove the owner's cookie."""
    response.delete_cookie(ADMIN_COOKIE, path="/", httponly=True, samesite="strict", secure=bool(os.getenv("RENDER")))
    return {"ok": True}


@router.get("/whoami")
def whoami(actor: dict = Depends(require_staff)) -> dict:
    """Who is signed in for staff work."""
    return {"name": actor["name"], "role": actor["role"]}


@router.get("/reports", dependencies=[Depends(require_staff)])
def reports() -> list[dict]:
    """The reports as staff see them, with what the sender typed about the place."""
    with get_conn() as conn:
        return scoring.report_rows(conn, for_staff=True)


class ReportStep(BaseModel):
    """Body of POST /admin/reports/{id}: one step, with what that step needs."""

    step: Literal["assign", "fixed", "reopen", "rename", "remove"]
    team: str = Field("", max_length=60)
    days: int = Field(3, ge=1, le=60)
    place: str = Field("", max_length=60)


@router.post("/reports/{report_id}")
def move_report(report_id: int, body: ReportStep, actor: dict = Depends(require_staff)) -> dict:
    """Move a report one step: assign it, mark it fixed, reopen it, name the place, or take it down."""
    now = datetime.now(timezone.utc)
    stamp = now.isoformat(timespec="seconds")
    team, place = " ".join(body.team.split()), " ".join(body.place.split())
    if body.step == "assign" and not team:
        raise HTTPException(400, "Say who will clean it.")
    with get_conn() as conn:
        spot = conn.execute("SELECT * FROM hotspots WHERE id = ? AND removed_at IS NULL", (report_id,)).fetchone()
        if spot is None:
            raise HTTPException(404, "report not found")
        clean = spot["cleaned_action_id"] is not None
        if body.step in ("assign", "fixed") and clean:
            raise HTTPException(409, "This spot is already clean. Reopen it first.")
        if body.step == "fixed" and not spot["assigned_to"]:
            raise HTTPException(409, "Assign the report first.")
        if body.step == "reopen" and not (clean or spot["fixed_at"]):
            raise HTTPException(409, "This report is already open.")
        if body.step == "assign":
            due = (now + timedelta(days=body.days)).isoformat(timespec="seconds")
            conn.execute("UPDATE hotspots SET assigned_to = ?, assigned_at = ?, due_at = ?, fixed_at = NULL, place = ? WHERE id = ?",
                         (team, stamp, due, place or spot["place"], report_id))
        elif body.step == "fixed":
            conn.execute("UPDATE hotspots SET fixed_at = ? WHERE id = ?", (stamp, report_id))
        elif body.step == "reopen":
            conn.execute("""UPDATE hotspots SET fixed_at = NULL, cleaned_action_id = NULL, cleaned_at = NULL
                            WHERE id = ?""", (report_id,))
            conn.execute("DELETE FROM report_marks WHERE hotspot_id = ? AND kind = 'dirty'", (report_id,))
        elif body.step == "rename":
            conn.execute("UPDATE hotspots SET place = ? WHERE id = ?", (place, report_id))
        else:  # a false report: hidden from everyone and its points go, but the row stays
            conn.execute("UPDATE hotspots SET removed_at = ? WHERE id = ?", (stamp, report_id))
            conn.execute("UPDATE actions SET status = 'rejected', points = 0, reviewed_by = ?, reviewed_at = ? WHERE id = ?",
                         (actor["name"], stamp, spot["action_id"]))
        note = team if body.step == "assign" else place if body.step == "rename" else ""
        conn.execute("INSERT INTO report_log (hotspot_id, step, note, actor_id, actor_name, at) VALUES (?, ?, ?, ?, ?, ?)",
                     (report_id, body.step, note, actor["id"], actor["name"], stamp))
        audit.add(conn, actor["id"], f"report_{body.step}", f"report {report_id}")
        return next((r for r in scoring.report_rows(conn, for_staff=True) if r["id"] == report_id), {"id": report_id, "removed": True})


@router.get("/people", dependencies=[Depends(require_admin)])
def people(q: str = Query("", max_length=40), after: str = Query("", max_length=24), limit: int = Query(PAGE, ge=1, le=100)) -> list[dict]:
    """Accounts by username, a page at a time; q looks in names and usernames, after = the last username already shown."""
    words = "%" + q.strip().lower().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
    with get_conn() as conn:
        rows = conn.execute(f"""SELECT {accounts.PUBLIC_FIELDS} FROM users u JOIN institutions i ON i.id = u.institution_id
                                WHERE u.username > ? AND (LOWER(u.name) LIKE ? ESCAPE '\\' OR u.username LIKE ? ESCAPE '\\')
                                ORDER BY u.username LIMIT ?""", (after, words, words, limit)).fetchall()
    return [accounts.public_user(r) for r in rows]


class PersonChange(BaseModel):
    """Body of POST /admin/people/{id}: a new role, or help for someone locked out."""

    role: Literal["member", "staff", "admin"] | None = None
    new_code: bool = False
    two_factor_off: bool = False  # for someone who lost both the phone and the backup codes


@router.post("/people/{user_id}")
def change_person(user_id: int, body: PersonChange, actor: dict = Depends(require_admin)) -> dict:
    """Change someone's role, give them a one-time reset code that expires, or turn off their two factor login."""
    if user_id == actor["id"]:
        raise HTTPException(400, "Another admin has to change your account.")
    code = accounts.new_recovery_code() if body.new_code else None
    code_hash = accounts.hash_secret(accounts.clean_code(code)) if code else None
    with get_conn() as conn:
        if not conn.execute("SELECT 1 FROM users WHERE id = ? AND username IS NOT NULL", (user_id,)).fetchone():
            raise HTTPException(404, "account not found")
        if body.role:
            conn.execute("UPDATE users SET role = ? WHERE id = ?", (body.role, user_id))
        if code_hash:
            until = (datetime.now(timezone.utc) + timedelta(hours=RESET_HOURS)).isoformat(timespec="seconds")
            conn.execute("UPDATE users SET recovery_hash = ?, recovery_until = ? WHERE id = ?", (code_hash, until, user_id))
        if body.two_factor_off:
            twofactor.turn_off(conn, user_id)
        for changed, event in ((body.role, f"role_{body.role}"), (body.new_code, "new_recovery_code"), (body.two_factor_off, "two_factor_off")):
            if changed:
                audit.add(conn, actor["id"], event, f"user {user_id}")
        return {"user": accounts.load_user(conn, user_id), "recovery_code": code}


@router.get("/log", dependencies=[Depends(require_admin)])
def log(before: int | None = Query(None, ge=1), limit: int = Query(PAGE, ge=1, le=100)) -> dict:
    """The audit log, newest first, and whether every entry is still as it was written."""
    with get_conn() as conn:
        return {"entries": audit.page(conn, before, limit), "broken_at": audit.first_broken(conn) if before is None else None}


@router.get("/system", dependencies=[Depends(require_admin)])
def system() -> dict:
    """Response times per address, the cache in use, and outside services that are failing."""
    return {**observe.numbers(), "cache": store.status(), "resting": outbound.resting()}
