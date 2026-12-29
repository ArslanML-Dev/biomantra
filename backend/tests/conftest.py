"""Shared test fixtures: a fresh database for every test (SQLite, or Postgres with TEST_DATABASE_URL)."""
import os
import uuid
from pathlib import Path
from typing import Iterator

import psycopg
import pytest

from app import db, outbound, staff, store


TEST_DATABASE_URL = os.getenv("TEST_DATABASE_URL", "")  # a throwaway database: its tables are dropped


@pytest.fixture
def fresh_db(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[Path]:
    """Point the app at an empty, seeded database."""
    monkeypatch.setattr(db, "DATABASE_URL", TEST_DATABASE_URL)
    monkeypatch.setattr(staff, "TWO_FACTOR_REQUIRED", False)  # has its own test
    store.clear()
    monkeypatch.setattr(store, "PREFIX", f"test:{uuid.uuid4().hex}:")  # nothing left over in Redis from another test
    outbound.clear()
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "test.db")
    if TEST_DATABASE_URL:
        db.close_pool()
        with psycopg.connect(TEST_DATABASE_URL) as conn:
            conn.execute("DROP TABLE IF EXISTS translations, backup_runs, schema_migrations, audit_log, backup_codes, drive_people, drives, report_marks, photos, report_log, sessions, hotspots, actions, users, institutions")
    db.init_db()
    yield tmp_path
    db.close_pool()
