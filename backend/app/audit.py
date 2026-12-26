"""Audit log: each entry is signed together with the one before it, so a changed or removed entry shows (SPEC §9)."""
import hashlib
import hmac
from typing import Any

from app import db, keys
from app.scoring import now_iso

START = "0" * 64


def _sign(before: str, at: str, actor_id: int | None, event: str, target: str) -> str:
    """HMAC over the entry and the hash before it. The key is not in the database."""
    text = "\x1f".join([before, at, str(actor_id), event, target])
    return hmac.new(keys.derive("audit"), text.encode(), hashlib.sha256).hexdigest()


def add(conn: Any, actor_id: int | None, event: str, target: str = "") -> None:
    """Write one entry in the caller's transaction. Ids only, never names, passwords or codes."""
    if db.DATABASE_URL:
        conn.execute("SELECT pg_advisory_xact_lock(4208)")  # entries are chained, so one writer at a time
    last = conn.execute("SELECT hash FROM audit_log ORDER BY id DESC LIMIT 1").fetchone()
    before, at = last["hash"] if last else START, now_iso()
    conn.execute("INSERT INTO audit_log (at, actor_id, event, target, hash) VALUES (?, ?, ?, ?, ?)",
                 (at, actor_id, event, target, _sign(before, at, actor_id, event, target)))


def first_broken(conn: Any) -> int | None:
    """The id of the first entry that does not fit the chain, or None when everything is as it was written."""
    before = START
    for r in conn.execute("SELECT id, at, actor_id, event, target, hash FROM audit_log ORDER BY id").fetchall():
        if not hmac.compare_digest(r["hash"], _sign(before, r["at"], r["actor_id"], r["event"], r["target"])):
            return r["id"]
        before = r["hash"]
    return None


def page(conn: Any, before: int | None, limit: int) -> list[dict]:
    """Newest entries first, with the actor's current username (owner = signed in with ADMIN_TOKEN)."""
    rows = conn.execute("""SELECT l.id, l.at, l.event, l.target, l.actor_id, u.username FROM audit_log l
                           LEFT JOIN users u ON u.id = l.actor_id WHERE l.id < ? ORDER BY l.id DESC LIMIT ?""",
                        (before or 2**31 - 1, limit)).fetchall()
    return [{"id": r["id"], "at": r["at"], "event": r["event"], "target": r["target"],
             "who": r["username"] or ("owner" if r["actor_id"] is None else "deleted account")} for r in rows]
