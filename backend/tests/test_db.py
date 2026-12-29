"""Storage tests: reports and photos survive a restart, and an unreachable database is handled."""
import io
import sqlite3

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app import db, main
from tests.test_api import client, post_action  # noqa: F401 (client is a fixture)


def test_report_and_photo_survive_restart(client: TestClient) -> None:  # noqa: F811
    """After the server stops and starts again, the report and its photo are still there."""
    post_action(client, seed=3)
    before = client.get("/me/actions").json()
    db.close_pool()
    with TestClient(main.app, cookies=client.cookies) as restarted:  # still signed in
        assert restarted.get("/me/actions").json() == before
        photo = restarted.get(before[0]["photo_url"])
        assert photo.status_code == 200 and "private" in photo.headers["cache-control"]
        assert max(Image.open(io.BytesIO(photo.content)).size) <= main.MAX_STORED_SIDE
        assert len(restarted.get("/meta").json()["institutions"]) == len(db.DEPARTMENTS) + 1  # seeded once, not twice


def test_photo_names_are_checked(client: TestClient) -> None:  # noqa: F811
    """Unknown photos give 404 and anything that is not a photo name is refused."""
    assert client.get(f"/uploads/{'0' * 32}.jpg").status_code == 404
    assert client.get("/uploads/..%2Fbiomantra.db").status_code in (404, 422)
    assert client.get("/uploads/biomantra.db").status_code == 422


def test_gps_keeps_full_precision(client: TestClient) -> None:  # noqa: F811
    """Latitude and longitude come back exactly as sent."""
    post_action(client, seed=4, lat=28.47251234567, lon=77.48891234567)
    with db.get_conn() as conn:
        row = conn.execute("SELECT lat, lon FROM actions").fetchone()
    assert (row["lat"], row["lon"]) == (28.47251234567, 77.48891234567)


def test_unreachable_database(monkeypatch: pytest.MonkeyPatch) -> None:
    """The server still starts, /health says so, and reports answer 503 without leaking the address."""
    db.close_pool()
    monkeypatch.setattr(db, "DATABASE_URL", "postgresql://u:hidden@127.0.0.1:1/x?connect_timeout=1")
    monkeypatch.setattr(db, "POOL_WAIT_S", 0.3)
    with TestClient(main.app) as broken:
        assert broken.get("/health").json()["storage"] == "unavailable"
        answer = broken.get("/hotspots")
        assert answer.status_code == 503 and "hidden" not in answer.text
    db.close_pool()


def test_database_from_before_accounts_is_upgraded(tmp_path, monkeypatch: pytest.MonkeyPatch) -> None:
    """A database without the newer columns gets them, twice in a row without harm, and keeps its rows."""
    monkeypatch.setattr(db, "DATABASE_URL", "")
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "old.db")
    old = sqlite3.connect(tmp_path / "old.db")
    old.executescript("""CREATE TABLE institutions (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE);
        CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT NOT NULL, institution_id INTEGER NOT NULL);
        INSERT INTO institutions VALUES (1, 'CSE-DS'); INSERT INTO users VALUES (1, 'Demo One', 1), (2, 'Demo Two', 1);""")
    old.close()
    db.init_db()
    db.init_db()
    with db.get_conn() as conn:
        rows = conn.execute("SELECT name, username, role FROM users ORDER BY id").fetchall()
    assert [tuple(r) for r in rows] == [("Demo One", None, "member"), ("Demo Two", None, "member")]
