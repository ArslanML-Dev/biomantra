"""What people do around a report: say they see it too, follow it, join a clean-up day, and read their updates (SPEC §9)."""
from datetime import datetime, timedelta, timezone
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app import accounts, audit, scoring, security, staff
from app.db import get_conn

router = APIRouter()
TAPS_PER_USER_HOUR = 120
MAX_UPDATES = 30
MAX_DAYS_AHEAD = 60


def limit_taps(user_id: int) -> None:
    """429 when one account sends far more taps than a person would."""
    if not security.allow(f"user:{user_id}", "taps", TAPS_PER_USER_HOUR, 3600):
        raise HTTPException(429, "That was a lot of taps. Please try again later.")


def find_report(conn: Any, report_id: int) -> Any:
    """A listed report with the id of the person who sent it, or 404."""
    spot = conn.execute("""SELECT h.*, a.user_id AS sender_id FROM hotspots h JOIN actions a ON a.id = h.action_id
                           WHERE h.id = ? AND h.removed_at IS NULL""", (report_id,)).fetchone()
    if spot is None:
        raise HTTPException(404, "report not found")
    return spot


def count_marks(conn: Any, report_id: int, kind: str) -> int:
    """How many people marked a report this way."""
    return conn.execute("SELECT COUNT(*) FROM report_marks WHERE hotspot_id = ? AND kind = ?", (report_id, kind)).fetchone()[0]


class Mark(BaseModel):
    """Body of POST /reports/{id}/mark. seen = I see it too, dirty = it is dirty again, follow = tell me what happens."""

    kind: Literal["seen", "dirty", "follow"]
    on: bool = True


@router.post("/reports/{report_id}/mark")
def mark_report(report_id: int, body: Mark, user: dict = Depends(accounts.current_user)) -> dict:
    """Add or take back one person's mark; each account counts once. Seeing a spot also follows it."""
    limit_taps(user["id"])
    with get_conn() as conn:
        spot = find_report(conn, report_id)
        clean = spot["cleaned_action_id"] is not None
        if body.on and body.kind == "seen" and clean:
            raise HTTPException(409, "This spot is already clean.")
        if body.on and body.kind == "seen" and spot["sender_id"] == user["id"]:
            raise HTTPException(409, "You sent this report, so you are already counted.")
        if body.on and body.kind == "dirty" and not clean:
            raise HTTPException(409, "This spot is still open.")
        if body.on:
            for kind in {body.kind, "follow"}:
                conn.execute("""INSERT INTO report_marks (hotspot_id, user_id, kind, at) VALUES (?, ?, ?, ?)
                                ON CONFLICT DO NOTHING""", (report_id, user["id"], kind, scoring.now_iso()))
        else:
            conn.execute("DELETE FROM report_marks WHERE hotspot_id = ? AND user_id = ? AND kind = ?",
                         (report_id, user["id"], body.kind))
        return {"seen": count_marks(conn, report_id, "seen"), "dirty": count_marks(conn, report_id, "dirty"),
                "mine": [r["kind"] for r in conn.execute("SELECT kind FROM report_marks WHERE hotspot_id = ? AND user_id = ? ORDER BY kind",
                                                         (report_id, user["id"])).fetchall()]}


@router.get("/me/marks")
def my_marks(user: dict = Depends(accounts.current_user)) -> dict:
    """What this person marked, joined and sent, so the buttons show the right state."""
    marks: dict[int, list[str]] = {}
    with get_conn() as conn:
        for r in conn.execute("SELECT hotspot_id, kind FROM report_marks WHERE user_id = ? ORDER BY kind", (user["id"],)).fetchall():
            marks.setdefault(r["hotspot_id"], []).append(r["kind"])
        drives = conn.execute("SELECT drive_id FROM drive_people WHERE user_id = ?", (user["id"],)).fetchall()
        sent = conn.execute("""SELECT h.id FROM hotspots h JOIN actions a ON a.id = h.action_id
                               WHERE a.user_id = ?""", (user["id"],)).fetchall()
    return {"marks": marks, "drives": [r["drive_id"] for r in drives], "sent": [r["id"] for r in sent]}


class Join(BaseModel):
    """Body of POST /drives/{id}/join."""

    on: bool = True


@router.post("/drives/{drive_id}/join")
def join_drive(drive_id: int, body: Join, user: dict = Depends(accounts.current_user)) -> dict:
    """Say you are coming to a clean-up day, or that you can't."""
    limit_taps(user["id"])
    with get_conn() as conn:
        drive = conn.execute("""SELECT d.id FROM drives d JOIN hotspots h ON h.id = d.hotspot_id
                                WHERE d.id = ? AND d.cancelled_at IS NULL AND d.starts_at > ?
                                AND h.removed_at IS NULL""", (drive_id, scoring.still_on())).fetchone()
        if drive is None:
            raise HTTPException(404, "This clean-up day is over or was called off.")
        if body.on:
            conn.execute("INSERT INTO drive_people (drive_id, user_id, at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING",
                         (drive_id, user["id"], scoring.now_iso()))
        else:
            conn.execute("DELETE FROM drive_people WHERE drive_id = ? AND user_id = ?", (drive_id, user["id"]))
        going = conn.execute("SELECT COUNT(*) FROM drive_people WHERE drive_id = ?", (drive_id,)).fetchone()[0]
    return {"going": going, "joined": body.on}


class DrivePlan(BaseModel):
    """Body of POST /admin/reports/{id}/drive; no start time calls the planned day off."""

    starts_at: datetime | None = None
    note: str = Field("", max_length=120)


@router.post("/admin/reports/{report_id}/drive")
def plan_drive(report_id: int, body: DrivePlan, actor: dict = Depends(staff.require_staff)) -> dict:
    """Plan a clean-up day people can join, move it, or call it off. People who joined stay on it when it moves."""
    now = datetime.now(timezone.utc)
    stamp = now.isoformat(timespec="seconds")
    with get_conn() as conn:
        spot = find_report(conn, report_id)
        planned = conn.execute("""SELECT id FROM drives WHERE hotspot_id = ? AND cancelled_at IS NULL AND starts_at > ?
                                  ORDER BY starts_at""", (report_id, scoring.still_on())).fetchone()
        if body.starts_at is None:
            if planned is None:
                raise HTTPException(409, "No clean-up day is planned here.")
            conn.execute("UPDATE drives SET cancelled_at = ? WHERE id = ?", (stamp, planned["id"]))
            step, note = "drive_off", ""
        else:
            starts = body.starts_at if body.starts_at.tzinfo else body.starts_at.replace(tzinfo=timezone.utc)
            if not now < starts < now + timedelta(days=MAX_DAYS_AHEAD):
                raise HTTPException(400, f"Pick a time in the next {MAX_DAYS_AHEAD} days.")
            if spot["cleaned_action_id"] is not None:
                raise HTTPException(409, "This spot is already clean.")
            step, note = "drive", starts.astimezone(timezone.utc).isoformat(timespec="seconds")
            words = " ".join(body.note.split())
            if planned:
                conn.execute("UPDATE drives SET starts_at = ?, note = ? WHERE id = ?", (note, words, planned["id"]))
            else:
                conn.execute("INSERT INTO drives (hotspot_id, starts_at, note, created_at) VALUES (?, ?, ?, ?)",
                             (report_id, note, words, stamp))
        conn.execute("INSERT INTO report_log (hotspot_id, step, note, actor_id, actor_name, at) VALUES (?, ?, ?, ?, ?, ?)",
                     (report_id, step, note, actor["id"], actor["name"], stamp))
        audit.add(conn, actor["id"], f"clean_up_day{'_off' if step == 'drive_off' else ''}", f"report {report_id}")
        return next(r for r in scoring.report_rows(conn, for_staff=True) if r["id"] == report_id)


@router.get("/me/updates")
def my_updates(user: dict = Depends(accounts.current_user)) -> list[dict]:
    """News on the reports this person sent or follows, and decisions on their photos; newest first."""
    with get_conn() as conn:
        spots = {r["id"]: r for r in conn.execute("""
            SELECT h.id, h.place, h.cleaned_at, a.user_id AS sender_id, c.user_id AS cleaner_id FROM hotspots h
            JOIN actions a ON a.id = h.action_id LEFT JOIN actions c ON c.id = h.cleaned_action_id
            WHERE h.removed_at IS NULL AND (a.user_id = ? OR h.id IN
              (SELECT hotspot_id FROM report_marks WHERE user_id = ? AND kind = 'follow'))""",
                                                      (user["id"], user["id"])).fetchall()}
        news = [{"kind": "clean", "report_id": s["id"], "place": s["place"], "note": "", "at": s["cleaned_at"]}
                for s in spots.values() if s["cleaned_at"] and s["cleaner_id"] != user["id"]]
        for r in conn.execute("""SELECT hotspot_id, step, note, actor_id, at FROM report_log
                                 WHERE step IN ('assign', 'fixed', 'reopen', 'drive', 'drive_off')
                                 AND hotspot_id IN (SELECT h.id FROM hotspots h JOIN actions a ON a.id = h.action_id
                                   WHERE a.user_id = ? UNION SELECT hotspot_id FROM report_marks WHERE user_id = ? AND kind = 'follow')
                                 ORDER BY id DESC LIMIT 60""", (user["id"], user["id"])).fetchall():
            spot = spots.get(r["hotspot_id"])
            if spot and r["actor_id"] != user["id"]:
                news.append({"kind": r["step"], "report_id": spot["id"], "place": spot["place"], "note": r["note"], "at": r["at"]})
        for r in conn.execute("""SELECT a.id, a.status, a.points, a.action_type, a.reviewed_at, h.id AS report_id, h.place FROM actions a
                                 LEFT JOIN hotspots h ON h.action_id = a.id AND h.removed_at IS NULL
                                 WHERE a.user_id = ? AND a.reviewed_at IS NOT NULL ORDER BY a.reviewed_at DESC LIMIT 30""",
                              (user["id"],)).fetchall():
            news.append({"kind": r["status"], "report_id": r["report_id"], "place": r["place"], "note": str(r["points"]),
                         "at": r["reviewed_at"]})
    return sorted(news, key=lambda n: n["at"], reverse=True)[:MAX_UPDATES]
