"""Points, hotspots, weekly goals and the leaderboard (SPEC §8)."""
from datetime import datetime, timedelta, timezone
from typing import Any

from app.verify import haversine_km

POINTS = {"sapling": 4, "segregated_bin": 2, "cleanup": 5, "dumping_report": 2}
SAPLING_NOTE = "+3 at 30 days, +3 at 90 days: pending re-check"
WEEKLY_GOAL = 50
HOTSPOT_CLOSE_KM = 0.150
STAY_LISTED_H = 3  # a clean-up day stays on the report until it is over
IST = timezone(timedelta(hours=5, minutes=30))


def now_iso() -> str:
    """Current UTC time as an ISO string (the format stored in the database)."""
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def week_start(now: datetime) -> datetime:
    """Monday 00:00 IST of the week containing `now`, returned in UTC."""
    local = now.astimezone(IST)
    monday = (local - timedelta(days=local.weekday())).replace(hour=0, minute=0, second=0,
                                                               microsecond=0)
    return monday.astimezone(timezone.utc)


def close_nearest_hotspot(conn: Any, action_id: int, lat: float, lon: float,
                          when: str) -> int | None:
    """Close the nearest open waste report within 150 m of a cleanup; return its id. Smoke and water need their own proof."""
    open_spots = conn.execute(
        "SELECT id, lat, lon FROM hotspots WHERE cleaned_action_id IS NULL AND removed_at IS NULL AND kind = 'waste'").fetchall()
    near = [(haversine_km(lat, lon, s["lat"], s["lon"]), s["id"]) for s in open_spots]
    near = [n for n in near if n[0] <= HOTSPOT_CLOSE_KM]
    if not near:
        return None
    close_hotspot(conn, min(near)[1], action_id, when)
    return min(near)[1]


def close_hotspot(conn: Any, spot_id: int, action_id: int, when: str) -> None:
    """Mark a spot clean, with the clean-up photo as proof. A volunteer's clean-up also counts as the fix."""
    conn.execute("""UPDATE hotspots SET cleaned_action_id = ?, cleaned_at = ?, fixed_at = COALESCE(fixed_at, ?)
                    WHERE id = ? AND cleaned_action_id IS NULL AND removed_at IS NULL""", (action_id, when, when, spot_id))


def still_on() -> str:
    """Clean-up days that started after this time are still shown."""
    return (datetime.now(timezone.utc) - timedelta(hours=STAY_LISTED_H)).isoformat(timespec="seconds")


def add_community(conn: Any, rows: list[dict]) -> list[dict]:
    """Add to each report how many people see it, how many say it is dirty again, and the next clean-up day."""
    counts = {(r["hotspot_id"], r["kind"]): r["n"] for r in conn.execute(
        "SELECT hotspot_id, kind, COUNT(*) AS n FROM report_marks GROUP BY hotspot_id, kind").fetchall()}
    drives: dict[int, dict] = {}
    for d in conn.execute("""SELECT d.id, d.hotspot_id, d.starts_at, d.note, COUNT(p.user_id) AS going
                             FROM drives d LEFT JOIN drive_people p ON p.drive_id = d.id
                             WHERE d.cancelled_at IS NULL AND d.starts_at > ?
                             GROUP BY d.id, d.hotspot_id, d.starts_at, d.note ORDER BY d.starts_at""", (still_on(),)).fetchall():
        drives.setdefault(d["hotspot_id"], {k: d[k] for k in ("id", "starts_at", "note", "going")})
    for row in rows:
        row["seen"] = counts.get((row["id"], "seen"), 0)
        row["dirty_again"] = 0 if row["open"] else counts.get((row["id"], "dirty"), 0)
        row["drive"] = drives.get(row["id"]) if row["open"] else None
    return rows


def report_rows(conn: Any, for_staff: bool = False) -> list[dict]:
    """Every report (waste, smoke or water) that is not taken down, with how far it has come and its photos.

    What the sender typed about the place is shown to staff only; the public sees the name staff confirmed.
    """
    rows = conn.execute("""SELECT h.*, a.photo_path, a.server_time, a.place AS typed_place, c.photo_path AS proof_path FROM hotspots h
                           LEFT JOIN actions a ON a.id = h.action_id
                           LEFT JOIN actions c ON c.id = h.cleaned_action_id
                           WHERE h.removed_at IS NULL ORDER BY h.id""").fetchall()
    return add_community(conn, [{"id": r["id"], "kind": r["kind"], "lat": r["lat"], "lon": r["lon"], "place": r["place"] or None,
             "sent_at": r["server_time"], "created_at": r["created_at"],
             "assigned_to": r["assigned_to"], "assigned_at": r["assigned_at"], "due_at": r["due_at"],
             "fixed_at": r["fixed_at"], "open": r["cleaned_action_id"] is None, "cleaned_at": r["cleaned_at"],
             "photo_url": f"/uploads/{r['photo_path']}" if r["photo_path"] else None,
             "proof_url": f"/uploads/{r['proof_path']}" if r["proof_path"] else None,
             **({"typed_place": r["typed_place"]} if for_staff else {})} for r in rows])


def apply_approval(conn: Any, action_id: int) -> int:
    """Give points for an approved action and update hotspots; return the points."""
    action = conn.execute("SELECT * FROM actions WHERE id = ?", (action_id,)).fetchone()
    points = POINTS[action["action_type"]]
    when = action["reviewed_at"] or action["server_time"]
    conn.execute("UPDATE actions SET points = ? WHERE id = ?", (points, action_id))
    if action["action_type"] == "dumping_report":
        conn.execute("INSERT INTO hotspots (action_id, lat, lon, created_at, kind) VALUES (?, ?, ?, ?, ?)",
                     (action_id, action["lat"], action["lon"], when, action["report_kind"] or "waste"))
    if action["action_type"] == "cleanup" and action["hotspot_id"]:
        close_hotspot(conn, action["hotspot_id"], action_id, when)
    elif action["action_type"] == "cleanup":
        close_nearest_hotspot(conn, action_id, action["lat"], action["lon"], when)
    return points


def leaderboard(conn: Any, scope: str, now: datetime) -> list[dict]:
    """Ranked users or institutions with total points, this week's points and goal progress."""
    since = week_start(now).isoformat(timespec="seconds")
    t = "u" if scope == "users" else "i"  # table alias to group by (fixed values, not user input)
    rows = conn.execute(f"""
        SELECT {t}.id AS id, {t}.name AS name,
               COALESCE(SUM(a.points), 0) AS points_total,
               COALESCE(SUM(CASE WHEN COALESCE(a.reviewed_at, a.server_time) >= ?
                                 THEN a.points END), 0) AS points_week
        FROM institutions i
        LEFT JOIN users u ON u.institution_id = i.id
        LEFT JOIN actions a ON a.user_id = u.id AND a.status = 'approved'
        {"WHERE u.username IS NOT NULL OR a.id IS NOT NULL" if scope == "users" else ""}
        GROUP BY {t}.id
        ORDER BY points_week DESC, points_total DESC, name""", (since,)).fetchall()
    return [{"rank": rank, **dict(r), "goal": WEEKLY_GOAL,
             "progress": round(min(1.0, r["points_week"] / WEEKLY_GOAL), 3)}
            for rank, r in enumerate(rows, 1)]


def impact_stats(conn: Any, now: datetime) -> dict:
    """Campus totals for the Impact page: actions by status and type, hotspots and time to clean."""
    by_status = dict(conn.execute("SELECT status, COUNT(*) FROM actions GROUP BY status").fetchall())
    by_type = dict(conn.execute("""SELECT action_type, COUNT(*) FROM actions WHERE status = 'approved'
                                   GROUP BY action_type""").fetchall())
    spots = conn.execute("SELECT created_at, cleaned_at FROM hotspots WHERE removed_at IS NULL").fetchall()
    hours = sorted((datetime.fromisoformat(s["cleaned_at"]) - datetime.fromisoformat(s["created_at"]))
                   .total_seconds() / 3600 for s in spots if s["cleaned_at"])
    since = week_start(now).isoformat(timespec="seconds")
    active = conn.execute("""SELECT COUNT(DISTINCT user_id) FROM actions WHERE status = 'approved'
                             AND COALESCE(reviewed_at, server_time) >= ?""", (since,)).fetchone()[0]
    points = conn.execute("SELECT COALESCE(SUM(points), 0) FROM actions WHERE status = 'approved'").fetchone()[0]
    return {
        "actions": {s: by_status.get(s, 0) for s in ("approved", "needs_review", "rejected")},
        "approved_by_type": {t: by_type.get(t, 0) for t in POINTS},
        "hotspots": {"reported": len(spots), "cleaned": len(hours), "open": len(spots) - len(hours)},
        "median_hours_to_clean": round(hours[len(hours) // 2], 1) if hours else None,
        "active_this_week": active, "points_total": points,
    }
