"""Second locks and safety nets: old password hashes, devices, renewed sessions, signed links, repeats, audit log, limits."""
import hashlib
import io

import pytest
import requests
from fastapi.testclient import TestClient
from PIL import Image

from app import accounts, audit, keys, main, observe, outbound, staff, store, verify
from app.db import get_conn
from tests.test_accounts import login, other  # noqa: F401 (other is a fixture)
from tests.test_api import PASSWORD, client, jpeg_bytes, post_action, sign_up  # noqa: F401 (client is a fixture)


def test_old_password_hash_still_works_and_is_replaced(client: TestClient, other: TestClient) -> None:  # noqa: F811
    """An account from before Argon2id signs in as before; its hash is upgraded on the way."""
    salt = b"0123456789abcdef"
    old = f"{salt.hex()}${hashlib.scrypt(PASSWORD.encode(), salt=salt, n=2**14, r=8, p=1).hex()}"
    with get_conn() as conn:
        conn.execute("UPDATE users SET password_hash = ? WHERE username = 'aarav'", (old,))
    assert login(other, password="wrong-password").status_code == 401
    assert login(other).status_code == 200
    with get_conn() as conn:
        assert conn.execute("SELECT password_hash FROM users WHERE username = 'aarav'").fetchone()[0].startswith("$argon2id$")
    assert login(other).status_code == 200


def test_every_failed_sign_in_says_the_same(client: TestClient, other: TestClient) -> None:  # noqa: F811
    """The answer does not say whether the username, the password or the recovery code was wrong."""
    recover = {"username": "aarav", "password": "new-lamp-4444", "code": "AAAA-BBBB-CCCC"}
    answers = [login(other, password="wrong-password"), login(other, username="nobody"), other.post("/auth/recover", json=recover)]
    assert {a.status_code for a in answers} == {401} and len({a.text for a in answers}) == 1


def test_devices_are_listed_and_can_be_signed_out(client: TestClient, other: TestClient) -> None:  # noqa: F811
    """The list names the browser, and signing out the others works at once."""
    phone = "Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36"
    other.post("/auth/login", json={"username": "aarav", "password": PASSWORD}, headers={"User-Agent": phone})
    devices = client.get("/me/sessions").json()
    assert len(devices) == 2 and [d["here"] for d in devices].count(True) == 1
    far = next(d for d in devices if not d["here"])
    assert far["device"] == "Chrome on Android"
    assert client.post("/me/sessions/end", json={"id": far["id"]}).status_code == 200
    assert other.get("/me").json()["user"] is None and client.get("/me").json()["user"]["username"] == "aarav"
    login(other)
    client.post("/me/sessions/end", json={})
    assert other.get("/me").json()["user"] is None and len(client.get("/me/sessions").json()) == 1


def test_session_is_renewed_once_a_day(client: TestClient) -> None:  # noqa: F811
    """An old token is swapped; the old one works for one more hour, and signing out the others ends it."""
    before = client.cookies[accounts.SESSION_COOKIE]
    client.get("/me")
    assert client.cookies[accounts.SESSION_COOKIE] == before
    with get_conn() as conn:
        conn.execute("UPDATE sessions SET created_at = '2020-01-01T00:00:00+00:00'")
    client.get("/me")
    after = client.cookies[accounts.SESSION_COOKIE]
    assert after != before and len(client.get("/me/sessions").json()) == 1
    old = {"Authorization": f"Bearer {before}"}
    tab = TestClient(main.app)
    assert tab.get("/me/marks", headers=old).status_code == 200
    client.post("/me/sessions/end", json={})
    assert tab.get("/me/marks", headers=old).status_code == 401 and client.get("/me/marks").status_code == 200


def test_old_phone_apps_keep_their_token(client: TestClient, other: TestClient) -> None:  # noqa: F811
    """An app that does not know about renewing is never signed out by it; a new one gets the new token."""
    token = login(other, client="app").json()["token"]
    with get_conn() as conn:
        conn.execute("UPDATE sessions SET created_at = NULL")
    phone, signed = TestClient(main.app), {"Authorization": f"Bearer {token}"}
    assert "token" not in phone.get("/me", headers=signed).json()
    assert phone.get("/me", headers={**signed, "X-App-Renew": "1"}).json()["token"] != token


def test_other_websites_cannot_send_changes(client: TestClient) -> None:  # noqa: F811
    """A form on another website is refused even if the browser sent the cookie."""
    assert client.post("/auth/logout", headers={"Sec-Fetch-Site": "cross-site"}).status_code == 403
    assert client.post("/auth/logout", headers={"Sec-Fetch-Site": "same-origin"}).status_code == 200


def test_unapproved_photo_needs_a_signed_link(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:  # noqa: F811
    """A waiting photo opens only through its link, which cannot be changed and expires; approval makes it public."""
    monkeypatch.setattr(verify, "detect", lambda image: [{"name": "potted plant", "conf": 0.4, "box": [0, 0, 9, 9]}])
    item = post_action(client)
    link = client.get("/me/actions").json()[0]["photo_url"]
    bare = link.split("?")[0]
    assert client.get(link).status_code == 200 and "private" in client.get(link).headers["cache-control"]
    assert client.get(bare).status_code == 404 and client.get(link[:-1] + ("0" if link[-1] != "0" else "1")).status_code == 404
    assert client.get(link.replace("?e=", "?e=9")).status_code == 404
    with monkeypatch.context() as later:
        later.setattr(keys.time, "time", lambda: 4e9)
        assert client.get(link).status_code == 404
    with get_conn() as conn:
        conn.execute("UPDATE actions SET status = 'approved' WHERE id = ?", (item["id"],))
    small = client.get(f"{bare}?small=1")
    assert small.status_code == 200 and small.headers["content-type"] == "image/webp"
    assert max(Image.open(io.BytesIO(small.content)).size) <= main.SMALL_SIDE


def test_repeated_send_gives_the_first_result(client: TestClient) -> None:  # noqa: F811
    """Sending the same photo again after a lost answer is not a duplicate and gives no second points."""
    first = post_action(client, send_key="a" * 20)
    again = post_action(client, send_key="a" * 20)
    assert first["status"] == "approved" and again["id"] == first["id"] and again["points"] == first["points"]
    assert len(client.get("/me/actions").json()) == 1


def test_only_photo_files_are_opened(client: TestClient) -> None:  # noqa: F811
    """The content decides, not the name: a GIF called .jpg is refused."""
    gif = io.BytesIO()
    Image.new("RGB", (20, 20)).save(gif, "GIF")
    data = {"action_type": "sapling", "lat": 28.47, "lon": 77.49, "client_time": "2026-12-26T00:00:00Z"}
    assert client.post("/actions", data=data, files={"photo": ("p.jpg", gif.getvalue(), "image/jpeg")}).status_code == 400


def test_too_many_photos_at_once_are_told_to_wait(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:  # noqa: F811
    """When every slot is taken the server says so, and the slots are free again afterwards."""
    monkeypatch.setattr(main, "PHOTO_WAIT_S", 0.01)
    data = {"action_type": "sapling", "lat": 28.47, "lon": 77.49, "client_time": "2026-12-26T00:00:00Z"}
    with main.PHOTO_SLOTS, main.PHOTO_SLOTS:
        busy = client.post("/actions", data=data, files={"photo": ("p.jpg", jpeg_bytes(1), "image/jpeg")})
    assert busy.status_code == 503 and busy.headers["retry-after"] == "60"
    for seed in range(3):
        post_action(client, seed)


def test_staff_pages_need_two_factor(client: TestClient, other: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:  # noqa: F811
    """A staff password alone does not open the staff page."""
    monkeypatch.setattr(staff, "TWO_FACTOR_REQUIRED", True)
    sign_up(other, "guard", role="staff")
    assert other.get("/admin/review").status_code == 403 and "two factor" in other.get("/admin/whoami").json()["detail"]
    with get_conn() as conn:
        conn.execute("UPDATE users SET totp_secret = 'x' WHERE username = 'guard'")
    assert other.get("/admin/review").status_code == 200


def test_audit_log_shows_tampering(client: TestClient, other: TestClient) -> None:  # noqa: F811
    """Changing or removing an entry in the database is noticed; only admins can read the log."""
    boss = sign_up(other, "boss", role="admin")["user"]
    aarav = client.get("/me").json()["user"]["id"]
    other.post(f"/admin/people/{aarav}", json={"role": "staff"})
    assert client.get("/admin/log").status_code == 403
    log = other.get("/admin/log").json()
    assert log["broken_at"] is None and log["entries"][0] == {**log["entries"][0], "event": "role_staff", "who": "boss", "target": f"user {aarav}"}
    with get_conn() as conn:
        conn.execute("UPDATE audit_log SET actor_id = ? WHERE actor_id = ? AND event = 'role_staff'", (aarav, boss["id"]))
    assert other.get("/admin/log").json()["broken_at"] == log["entries"][0]["id"]
    with get_conn() as conn:
        first = conn.execute("SELECT MIN(id) FROM audit_log").fetchone()[0]
        conn.execute("DELETE FROM audit_log WHERE id = ?", (first,))
        assert audit.first_broken(conn) == first + 1


def test_people_are_paged_and_searched(client: TestClient, other: TestClient) -> None:  # noqa: F811
    """Search words are words, not patterns."""
    sign_up(other, "boss", role="admin")
    names = lambda **q: [p["username"] for p in other.get("/admin/people", params=q).json()]  # noqa: E731
    assert names(limit=1) == ["aarav"] and names(limit=1, after="aarav") == ["boss"]
    assert names(q="AAR") == ["aarav"] and names(q="%") == [] and names(q="_") == []


def test_two_factor_key_is_encrypted(monkeypatch: pytest.MonkeyPatch) -> None:
    """With DATA_KEY the stored value is unreadable, older plain values still work, and a wrong key gives nothing."""
    monkeypatch.setattr(keys, "DATA_KEY", "one")
    stored = keys.lock("SECRET")
    assert "SECRET" not in stored and keys.unlock(stored) == "SECRET" and keys.unlock("OLD") == "OLD"
    monkeypatch.setattr(keys, "DATA_KEY", "two")
    assert keys.unlock(stored) is None


def test_circuit_breaker_and_host_list(monkeypatch: pytest.MonkeyPatch) -> None:
    """Unknown hosts are never contacted; a failing service is left alone for a while, then tried again."""
    outbound.clear()
    calls = []

    def fail(url: str, **_: object) -> None:
        calls.append(url)
        raise requests.Timeout("slow")
    monkeypatch.setattr(requests, "get", fail)
    for bad in ("https://169.254.169.254/latest", "http://api.open-meteo.com/", "https://api.open-meteo.com.evil.example/"):
        with pytest.raises(ValueError):
            outbound.call("get", bad, 1)
    for _ in range(outbound.FAILURES_TO_OPEN + 3):
        with pytest.raises(requests.RequestException):
            outbound.call("get", "https://api.open-meteo.com/v1", 1)
    assert len(calls) == outbound.FAILURES_TO_OPEN and outbound.resting() == ["api.open-meteo.com"]
    monkeypatch.setattr(outbound.time, "time", lambda: 9e9)
    with pytest.raises(requests.Timeout):
        outbound.call("get", "https://api.open-meteo.com/v1", 1)


def test_public_lists_are_cached_until_something_changes(client: TestClient) -> None:  # noqa: F811
    """A new approved photo is counted at once although the list is cached."""
    assert client.get("/stats").json()["actions"]["approved"] == 0
    post_action(client)
    assert client.get("/stats").json()["actions"]["approved"] == 1


def test_redis_failure_does_not_stop_the_app(monkeypatch: pytest.MonkeyPatch) -> None:
    """With Redis down, limits and caches continue in this process."""
    monkeypatch.setattr(store, "_redis", store.redis.Redis.from_url("redis://127.0.0.1:1", socket_connect_timeout=0.1))
    monkeypatch.setattr(store, "_off_until", 0.0)
    assert store.add_hit("x", 1, 60) and not store.add_hit("x", 1, 60) and store.count_hits("x", 60) == 1
    store.put("k", {"a": 1}, 60)
    assert store.get("k") == {"a": 1} and store.status() == "memory"


def test_system_numbers(client: TestClient) -> None:  # noqa: F811
    """p95 is measured per address pattern, not per id."""
    assert observe.percentile(list(range(1, 101)), 0.95) == 96
    client.get(f"/uploads/{'0' * 32}.jpg")
    assert "GET /uploads/{name}" in [r["name"] for r in observe.numbers()["routes"]]
    assert client.get("/admin/system").status_code == 403
