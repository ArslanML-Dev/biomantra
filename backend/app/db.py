"""Database: Postgres when DATABASE_URL is set (the live server), else a local SQLite file (SPEC §6)."""
import logging
import os
import re
import sqlite3
import threading
import time
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator

import psycopg
from psycopg_pool import ConnectionPool, PoolTimeout

logger = logging.getLogger("biomantra")
BACKEND_DIR = Path(__file__).resolve().parent.parent
DB_PATH = Path(os.getenv("BIOMANTRA_DB", BACKEND_DIR / "biomantra.db"))
DATABASE_URL = os.getenv("DATABASE_URL", "")
# Errors that mean "the database cannot be reached", which the API answers with 503.
UNAVAILABLE = (psycopg.OperationalError, PoolTimeout, sqlite3.OperationalError)

# Written for SQLite; postgres_types() swaps the few type names that differ.
SCHEMA = """
CREATE TABLE IF NOT EXISTS institutions (id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL);
CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, name TEXT NOT NULL,
  institution_id INTEGER REFERENCES institutions(id));
CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
  expires_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS actions (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  action_type TEXT NOT NULL CHECK (action_type IN ('sapling','segregated_bin','cleanup','dumping_report')),
  photo_path TEXT NOT NULL, before_photo_path TEXT,
  lat REAL NOT NULL, lon REAL NOT NULL,
  client_time TEXT NOT NULL, server_time TEXT NOT NULL,
  phash TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('approved','needs_review','rejected')),
  reasons TEXT NOT NULL,
  confidence REAL, detections TEXT,
  model_version TEXT, points INTEGER DEFAULT 0,
  reviewed_by TEXT, reviewed_at TEXT
);
CREATE TABLE IF NOT EXISTS hotspots (
  id INTEGER PRIMARY KEY, action_id INTEGER REFERENCES actions(id),
  lat REAL, lon REAL, created_at TEXT, cleaned_action_id INTEGER, cleaned_at TEXT
);
-- who moved a report, and when
CREATE TABLE IF NOT EXISTS report_log (
  id INTEGER PRIMARY KEY, hotspot_id INTEGER NOT NULL REFERENCES hotspots(id), step TEXT NOT NULL, note TEXT,
  actor_id INTEGER, actor_name TEXT NOT NULL, at TEXT NOT NULL
);
-- one row per person and kind: seen (I see it too), dirty (dirty again after a clean-up), follow
CREATE TABLE IF NOT EXISTS report_marks (
  hotspot_id INTEGER NOT NULL REFERENCES hotspots(id), user_id INTEGER NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY (hotspot_id, user_id, kind)
);
-- clean-up days staff plan at a reported spot, and who is coming
CREATE TABLE IF NOT EXISTS drives (
  id INTEGER PRIMARY KEY, hotspot_id INTEGER NOT NULL REFERENCES hotspots(id), starts_at TEXT NOT NULL, note TEXT,
  created_at TEXT NOT NULL, cancelled_at TEXT
);
CREATE TABLE IF NOT EXISTS drive_people (
  drive_id INTEGER NOT NULL REFERENCES drives(id), user_id INTEGER NOT NULL REFERENCES users(id),
  at TEXT NOT NULL, PRIMARY KEY (drive_id, user_id)
);
CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL);
-- photos live beside their report, so both are saved together or not at all
CREATE TABLE IF NOT EXISTS photos (name TEXT PRIMARY KEY, data BLOB NOT NULL, created_at TEXT NOT NULL);
-- one-time codes for two factor login; a used code is deleted
CREATE TABLE IF NOT EXISTS backup_codes (
  user_id INTEGER NOT NULL REFERENCES users(id), code_hash TEXT NOT NULL, PRIMARY KEY (user_id, code_hash)
);
-- indexes for the queries that run on every page view or upload
CREATE INDEX IF NOT EXISTS idx_actions_status ON actions(status);
CREATE INDEX IF NOT EXISTS idx_actions_user ON actions(user_id, id);
CREATE INDEX IF NOT EXISTS idx_hotspots_open ON hotspots(cleaned_action_id);
CREATE INDEX IF NOT EXISTS idx_marks_user ON report_marks(user_id);
CREATE INDEX IF NOT EXISTS idx_drives_spot ON drives(hotspot_id);
CREATE INDEX IF NOT EXISTS idx_hotspots_action ON hotspots(action_id);
CREATE INDEX IF NOT EXISTS idx_log_spot ON report_log(hotspot_id, id);
CREATE INDEX IF NOT EXISTS idx_drive_people_user ON drive_people(user_id);
CREATE INDEX IF NOT EXISTS idx_users_institution ON users(institution_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);
"""

# Columns added after the first release: (table, column, type). init_db() adds the ones that are missing.
ADDED_COLUMNS = [
    ("users", "username", "TEXT"), ("users", "password_hash", "TEXT"), ("users", "recovery_hash", "TEXT"),
    ("users", "role", "TEXT NOT NULL DEFAULT 'member'"), ("users", "created_at", "TEXT"),
    ("users", "totp_secret", "TEXT"), ("users", "totp_pending", "TEXT"), ("users", "totp_last", "INTEGER"),
    ("actions", "place", "TEXT"), ("actions", "hotspot_id", "INTEGER"),
    ("hotspots", "place", "TEXT"), ("hotspots", "assigned_to", "TEXT"), ("hotspots", "assigned_at", "TEXT"),
    ("hotspots", "due_at", "TEXT"), ("hotspots", "fixed_at", "TEXT"), ("hotspots", "removed_at", "TEXT"),
]
# Demo users from before accounts have no username; many NULLs are allowed in a unique index.
LATER_INDEXES = ["CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username ON users(username)",
                 "CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)"]

# Newer changes, applied once each and in order; schema_migrations remembers which ones ran. Never edit an old one, add the next.
MIGRATIONS: list[tuple[int, str, list[str]]] = [
    (1, "devices, audit log, safe retries, photo lookup", [
        "ALTER TABLE sessions ADD COLUMN device TEXT", "ALTER TABLE sessions ADD COLUMN created_at TEXT",
        "ALTER TABLE sessions ADD COLUMN seen_at TEXT", "ALTER TABLE sessions ADD COLUMN replaced INTEGER NOT NULL DEFAULT 0",
        """CREATE TABLE IF NOT EXISTS audit_log (id INTEGER PRIMARY KEY, at TEXT NOT NULL, actor_id INTEGER,
           event TEXT NOT NULL, target TEXT NOT NULL, hash TEXT UNIQUE NOT NULL)""",
        "ALTER TABLE actions ADD COLUMN send_key TEXT",
        "CREATE UNIQUE INDEX IF NOT EXISTS idx_actions_send_key ON actions(user_id, send_key)",
        "CREATE INDEX IF NOT EXISTS idx_actions_photo ON actions(photo_path)",
        "CREATE INDEX IF NOT EXISTS idx_actions_before ON actions(before_photo_path)"]),
    (2, "when the nightly backup ran", [
        "CREATE TABLE IF NOT EXISTS backup_runs (id INTEGER PRIMARY KEY, at TEXT NOT NULL, table_rows INTEGER, photos INTEGER, bytes INTEGER)"]),
    (3, "what a report is about: waste, smoke or water", [
        "ALTER TABLE actions ADD COLUMN report_kind TEXT",
        "ALTER TABLE hotspots ADD COLUMN kind TEXT NOT NULL DEFAULT 'waste'"]),
    (4, "when a reset link from an admin stops working", [
        "ALTER TABLE users ADD COLUMN recovery_until TEXT"]),
    (5, "the site's words in more languages, each translated once", [
        "CREATE TABLE IF NOT EXISTS translations (lang TEXT NOT NULL, source TEXT NOT NULL, text TEXT NOT NULL, PRIMARY KEY (lang, source))"]),
    (6, "ask again for Punjabi sentences left in English", ["DELETE FROM translations WHERE lang = 'pa' AND text = source"]),
]

DEPARTMENTS = ["CSE-DS", "CSE-AI", "CSE-AIML", "CSE-IT", "ECE"]
EVERYONE = "Villages and neighbours"  # for people who did not say where they live; the picture view looks for this name
STATES = ["Andaman and Nicobar", "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chandigarh", "Chhattisgarh",
          "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Goa", "Gujarat", "Haryana", "Himachal Pradesh",
          "Jammu and Kashmir", "Jharkhand", "Karnataka", "Kerala", "Ladakh", "Lakshadweep", "Madhya Pradesh", "Maharashtra",
          "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Puducherry", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu",
          "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal"]


def postgres_types(sql: str) -> str:
    """The same SQL in Postgres types (REAL there has only ~7 digits, too few for GPS)."""
    sql = sql.replace("id INTEGER PRIMARY KEY", "id INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY")
    return re.sub(r"\bREAL\b", "DOUBLE PRECISION", sql).replace("BLOB", "BYTEA")


class Row(tuple):
    """A Postgres row that works like sqlite3.Row: row[0], row["name"] and dict(row)."""

    names: tuple[str, ...]

    def keys(self) -> tuple[str, ...]:
        """Column names, which also makes dict(row) work."""
        return self.names

    def __getitem__(self, key: Any) -> Any:
        """Look up a value by column name or by position."""
        return tuple.__getitem__(self, self.names.index(key) if isinstance(key, str) else key)


def make_row(cursor: psycopg.Cursor) -> Any:
    """psycopg row factory that builds Row objects."""
    names = tuple(column.name for column in cursor.description or ())

    def build(values: Any) -> Row:
        row = Row(values)
        row.names = names
        return row
    return build


class PostgresConnection:
    """Gives a Postgres connection the one sqlite3 method the app uses, so all queries are written once."""

    def __init__(self, conn: psycopg.Connection) -> None:
        self.conn = conn

    def execute(self, sql: str, params: tuple = ()) -> psycopg.Cursor:
        """Run one query written with ? placeholders."""
        return self.conn.execute(sql.replace("?", "%s"), params)


_pool: ConnectionPool | None = None
_lock = threading.Lock()
_retry_at = 0.0  # after a failed connection, answer "unavailable" at once until this time
POOL_WAIT_S = 4.0  # below the host's 5 s health-check limit, so a database outage never restarts the server
RETRY_PAUSE_S = 20.0
QUERY_LIMIT = "15s"  # a stuck query is stopped, so it cannot hold one of the few connections for ever


def _set_limits(conn: psycopg.Connection) -> None:
    """Runs once for every new connection in the pool."""
    conn.execute(f"SET statement_timeout = '{QUERY_LIMIT}'")
    conn.commit()


def _open_pool() -> ConnectionPool:
    """The shared Postgres pool; the first caller opens it and prepares the tables."""
    global _pool, _retry_at
    with _lock:
        if _pool is None:
            if time.time() < _retry_at:
                raise PoolTimeout("the database did not answer a moment ago")
            # min_size=0 lets the server start while the database is down; check replaces dropped connections.
            pool = ConnectionPool(DATABASE_URL, min_size=0, max_size=4, timeout=POOL_WAIT_S, open=True,
                                  check=ConnectionPool.check_connection, configure=_set_limits,
                                  kwargs={"row_factory": make_row, "prepare_threshold": None, "connect_timeout": 3})
            try:
                with pool.connection() as conn:
                    conn.execute("SELECT pg_advisory_xact_lock(4207)")  # one server at a time creates and seeds
                    conn.execute(postgres_types(SCHEMA))
                    upgrade(PostgresConnection(conn), postgres=True)
                    lock_tables(conn)
                    seed(PostgresConnection(conn))
            except Exception:
                pool.close()
                _retry_at = time.time() + RETRY_PAUSE_S
                raise
            _pool = pool
        return _pool


def close_pool() -> None:
    """Close the Postgres pool on shutdown and between tests."""
    global _pool, _retry_at
    with _lock:
        if _pool is not None:
            _pool.close()
        _pool, _retry_at = None, 0.0
        _checked.clear()


@contextmanager
def get_conn() -> Iterator[Any]:
    """Open a connection with dict-like rows; commit on success, roll back on an error."""
    if DATABASE_URL:
        with (_pool or _open_pool()).connection() as pg:
            yield PostgresConnection(pg)
        return
    conn = sqlite3.connect(DB_PATH, timeout=10)  # wait up to 10 s for another writer instead of failing
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def upgrade(conn: Any, postgres: bool) -> None:
    """Add columns that a database from an earlier version does not have yet; nothing is removed."""
    for table, column, kind in ADDED_COLUMNS:
        if postgres:
            conn.execute(f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS {column} {kind}")
        elif column not in [r["name"] for r in conn.execute(f"PRAGMA table_info({table})").fetchall()]:
            conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {kind}")
    for sql in LATER_INDEXES:
        conn.execute(sql)
    done = {r["version"] for r in conn.execute("SELECT version FROM schema_migrations").fetchall()}
    for version, name, steps in MIGRATIONS:
        if version not in done:
            for sql in steps:
                conn.execute(postgres_types(sql) if postgres else sql)
            conn.execute("INSERT INTO schema_migrations (version, name) VALUES (?, ?)", (version, name))


def lock_tables(conn: psycopg.Connection) -> None:
    """Row level security without policies: only this server's role (the owner of the tables) can read or change rows.

    The browser never talks to the database, so this is a second lock in case another role is ever given access.
    """
    open_tables = conn.execute("""SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                                  WHERE n.nspname = current_schema() AND c.relkind = 'r' AND NOT c.relrowsecurity
                                  AND pg_get_userbyid(c.relowner) = current_user""").fetchall()
    for name in [r["relname"] for r in open_tables]:
        if name in re.findall(r"CREATE TABLE IF NOT EXISTS (\w+)", SCHEMA + str(MIGRATIONS)):
            conn.execute(f"ALTER TABLE {name} ENABLE ROW LEVEL SECURITY")


def seed(conn: Any) -> None:
    """Add the departments of the first version if the database is empty, then every state and the group for everyone else."""
    if not conn.execute("SELECT COUNT(*) FROM institutions").fetchone()[0]:
        for name in DEPARTMENTS:
            conn.execute("INSERT INTO institutions (name) VALUES (?)", (name,))
    have = {r["name"] for r in conn.execute("SELECT name FROM institutions").fetchall()}
    for name in (EVERYONE, *STATES):
        if name not in have:
            conn.execute("INSERT INTO institutions (name) VALUES (?) ON CONFLICT DO NOTHING", (name,))


def init_db() -> None:
    """Create the tables and add the groups that are missing."""
    if DATABASE_URL:
        _open_pool()
        return
    with get_conn() as conn:
        # WAL lets many readers (leaderboard, map) run while one upload writes; it is stored in the file.
        conn.execute("PRAGMA journal_mode=WAL")
        conn.executescript(SCHEMA)
        upgrade(conn, postgres=False)
        seed(conn)


def last_backup() -> str | None:
    """When the newest nightly backup was made (as of the last storage check), for /health."""
    return _checked.get("backup")


_checked: dict[str, Any] = {}  # last storage check, so frequent health checks do not each query the database


def storage_status() -> str:
    """For /health: "permanent" or "temporary" storage, or "unavailable"; checked at most once a minute."""
    if time.time() - _checked.get("at", 0) < 60:
        return _checked["status"]
    try:
        with get_conn() as conn:
            last = conn.execute("SELECT MAX(at) FROM backup_runs").fetchone()[0]
        _checked["backup"] = last
        status = "permanent" if DATABASE_URL else "temporary"
    except UNAVAILABLE:
        logger.exception("database check failed")
        status = "unavailable"
    _checked.update(at=time.time(), status=status)
    return status
