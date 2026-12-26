"""Restoring a nightly backup (Postgres only, like the live server)."""
import json
import os

import psycopg
import pytest
from fastapi.testclient import TestClient

from app import db, main
from scripts.restore_backup import ORDER, restore
from tests.test_api import PASSWORD, client, post_action  # noqa: F401 (client is a fixture)

pytestmark = pytest.mark.skipif(not os.getenv("TEST_DATABASE_URL"), reason="needs Postgres")


def test_restored_database_works(client: TestClient) -> None:  # noqa: F811
    """After a restore people can sign in, points are there, the audit log is intact and new rows get new ids."""
    post_action(client)
    with psycopg.connect(db.DATABASE_URL) as conn:
        names = [r[0] for r in conn.execute("SELECT tablename FROM pg_tables WHERE schemaname = current_schema()").fetchall()]
        assert set(names) == {*ORDER, "photos", "sessions", "backup_runs", "schema_migrations"}, "a new table needs a place in ORDER"
        tables = {n: conn.execute(f"SELECT COALESCE(json_agg(t), '[]') FROM {n} t").fetchone()[0] for n in ORDER}
        with pytest.raises(SystemExit):
            restore(conn, tables, None)  # not empty, so nothing is touched
        conn.execute("TRUNCATE sessions, photos, " + ", ".join(ORDER) + " RESTART IDENTITY")
        restore(conn, json.loads(json.dumps(tables)), None)
    phone = TestClient(main.app)
    assert phone.post("/auth/login", json={"username": "aarav", "password": PASSWORD}).status_code == 200
    assert phone.get("/me/actions").json()[0]["points"] == 4
    assert post_action(phone, seed=5)["id"] == 2
    with db.get_conn() as conn:
        from app import audit
        assert audit.first_broken(conn) is None
