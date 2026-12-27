"""Accounts, roles and following a report from sent to fixed (SPEC §9)."""
from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient

from app import accounts, main, security, staff, verify
from app.config import settings
from app.db import get_conn
from tests.test_api import PASSWORD, client, jpeg_bytes, post_action, sign_up  # noqa: F401 (client is a fixture)

BOTTLES = [{"name": "bottle", "conf": 0.9, "box": [0, 0, 1, 1]}] * 3


@pytest.fixture
def other(client: TestClient) -> TestClient:  # noqa: F811
    """A second browser, not signed in, on the same server."""
    return TestClient(main.app)


def login(browser: TestClient, username: str = "aarav", password: str = PASSWORD, **extra):
    """POST /auth/login."""
    return browser.post("/auth/login", json={"username": username, "password": password, **extra})


def test_sign_up_sets_a_private_cookie_and_stores_only_hashes(other: TestClient) -> None:
    """The cookie is HttpOnly and strict; password, recovery code and token are never stored as they are."""
    resp = other.post("/auth/register", json={"username": "Diya.P", "password": PASSWORD, "name": " Diya  Patel ",
                                              "institution_id": 2})
    cookie = resp.headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=strict" in cookie and resp.headers["cache-control"] == "no-store"
    body = resp.json()
    assert "token" not in body and body["user"]["username"] == "diya.p" and body["user"]["name"] == "Diya Patel"
    assert body["user"]["role"] == "member"
    token = other.cookies[accounts.SESSION_COOKIE]
    with get_conn() as conn:
        user = dict(conn.execute("SELECT * FROM users WHERE username = 'diya.p'").fetchone())
        sessions = [r["token_hash"] for r in conn.execute("SELECT token_hash FROM sessions").fetchall()]
    assert PASSWORD not in str(user) and body["recovery_code"] not in str(user) and token not in sessions
    assert other.get("/me").json()["user"]["username"] == "diya.p"


@pytest.mark.parametrize("change, status", [
    ({"username": "aarav"}, 409), ({"username": "no spaces"}, 400), ({"password": "short"}, 422),
    ({"password": "password1"}, 400), ({"institution_id": 99}, 400), ({"name": "   "}, 400)])
def test_bad_sign_ups_are_refused(other: TestClient, change: dict, status: int) -> None:
    """Taken or odd usernames, weak passwords, unknown departments and empty names."""
    body = {"username": "newone", "password": PASSWORD, "name": "New One", "institution_id": 1, **change}
    assert other.post("/auth/register", json=body).status_code == status
    assert other.get("/me").json() == {"user": None}


def test_nobody_can_give_themselves_a_role(other: TestClient) -> None:
    """Extra fields in the sign-up form are ignored."""
    other.post("/auth/register", json={"username": "sneaky", "password": PASSWORD, "name": "Sneaky", "institution_id": 1,
                                       "role": "admin"})
    assert other.get("/me").json()["user"]["role"] == "member"
    assert other.get("/admin/people").status_code == 403


def test_login_logout_and_expiry(client: TestClient, other: TestClient) -> None:  # noqa: F811
    """Signing out ends only that browser's session, on the server too; an expired session is refused."""
    assert login(other, "AARAV").status_code == 200
    token = other.cookies[accounts.SESSION_COOKIE]
    other.post("/auth/logout")
    other.cookies.set(accounts.SESSION_COOKIE, token)
    assert other.get("/me/actions").status_code == 401
    assert client.get("/me/actions").status_code == 200
    with get_conn() as conn:
        conn.execute("UPDATE sessions SET expires_at = '2020-01-01T00:00:00+00:00'")
    assert client.get("/me/actions").status_code == 401


def test_wrong_passwords_lock_the_name(client: TestClient, other: TestClient) -> None:  # noqa: F811
    """Unknown names and wrong passwords get the same answer; eight failures lock the name for a while."""
    assert login(other, "nobody").json() == login(other, password="wrong-password").json()
    for _ in range(accounts.MAX_FAILURES_PER_NAME - 1):
        assert login(other, password="wrong-password").status_code == 401
    assert login(other).status_code == 429
    assert client.get("/me/actions").status_code == 200  # people already signed in are not affected


def test_recovery_code_works_once_and_signs_out_everywhere(client: TestClient, other: TestClient) -> None:  # noqa: F811
    """The code sets a new password, ends old sessions and is replaced."""
    code = sign_up(other, "diya")["recovery_code"]
    third = TestClient(main.app)
    body = {"username": "diya", "password": "another-lamp-43", "code": code.lower().replace("-", " ")}
    done = third.post("/auth/recover", json=body)
    assert done.status_code == 200 and done.json()["recovery_code"] != code
    assert other.get("/me").json() == {"user": None}
    assert third.post("/auth/recover", json=body).status_code == 401
    assert login(other, "diya").status_code == 401
    assert login(other, "diya", "another-lamp-43").status_code == 200


def test_phone_app_uses_a_token(other: TestClient) -> None:
    """The app gets a token instead of a cookie and sends it as a bearer header."""
    resp = login(other, client="app")
    assert "set-cookie" not in resp.headers
    headers = {"Authorization": f"Bearer {resp.json()['token']}"}
    assert other.get("/me/actions", headers=headers).status_code == 200
    assert other.get("/me/actions").status_code == 401


def test_photos_need_an_account(other: TestClient) -> None:
    """Nobody can send photos without signing in, or on behalf of someone else."""
    data = {"user_id": 1, "action_type": "sapling", "lat": settings.LAT, "lon": settings.LON,
            "client_time": datetime.now(timezone.utc).isoformat()}
    resp = other.post("/actions", data=data, files={"photo": ("p.jpg", jpeg_bytes(1), "image/jpeg")})
    assert resp.status_code == 401
    assert "users" not in other.get("/meta").json()


def test_delete_account(client: TestClient) -> None:  # noqa: F811
    """Deleting needs the password; it removes the person's details and keeps the checked photo without a name."""
    post_action(client)
    assert client.post("/me/delete", json={"password": "wrong-password"}).status_code == 401
    assert client.post("/me/delete", json={"password": PASSWORD}).status_code == 200
    assert client.get("/me").json() == {"user": None} and login(client).status_code == 401
    board = client.get("/leaderboard", params={"scope": "users"}).json()
    assert [(r["name"], r["points_total"]) for r in board] == [("Former member", 4)]


def test_roles(client: TestClient, other: TestClient) -> None:  # noqa: F811
    """Staff can check photos but not give roles; an admin can, but not to themselves; a removed role ends access."""
    staff_id = sign_up(other, "guard", role="staff")["user"]["id"]
    assert other.get("/admin/review").status_code == 200 and other.get("/admin/people").status_code == 403
    boss = TestClient(main.app)
    boss_id = sign_up(boss, "boss", role="admin")["user"]["id"]
    assert {p["username"] for p in boss.get("/admin/people").json()} == {"aarav", "guard", "boss"}
    assert boss.post(f"/admin/people/{boss_id}", json={"role": "member"}).status_code == 400
    assert boss.post(f"/admin/people/{staff_id}", json={"role": "member"}).json()["user"]["role"] == "member"
    assert other.get("/admin/review").status_code == 403
    code = boss.post(f"/admin/people/{staff_id}", json={"new_code": True}).json()["recovery_code"]
    body = {"username": "guard", "password": "another-lamp-43", "code": code}
    assert other.post("/auth/recover", json=body).status_code == 200


def test_reset_code_from_an_admin_expires(client: TestClient, other: TestClient) -> None:  # noqa: F811
    """An admin's code stops working after a day; the code given after a reset does not."""
    user_id = sign_up(other, "diya")["user"]["id"]
    client.post("/admin/login", json={"token": settings.ADMIN_TOKEN})

    def reset(code: str):  # noqa: ANN202
        return other.post("/auth/recover", json={"username": "diya", "password": "another-lamp-43", "code": code})

    def expire() -> None:
        with get_conn() as conn:
            conn.execute("UPDATE users SET recovery_until = ? WHERE id = ? AND recovery_until IS NOT NULL",
                         ("2020-01-01T00:00:00+00:00", user_id))

    late = client.post(f"/admin/people/{user_id}", json={"new_code": True}).json()["recovery_code"]
    expire()
    assert reset(late).status_code == 401
    fresh = client.post(f"/admin/people/{user_id}", json={"new_code": True}).json()["recovery_code"]
    kept = reset(fresh).json()["recovery_code"]
    expire()
    assert reset(fresh).status_code == 401 and reset(kept).status_code == 200


def test_owner_token_can_make_the_first_admin(client: TestClient) -> None:  # noqa: F811
    """Signing in with ADMIN_TOKEN counts as an admin, so the first account can be promoted."""
    client.post("/admin/login", json={"token": settings.ADMIN_TOKEN})
    me = client.get("/me").json()["user"]
    assert client.get("/admin/whoami").json() == {"name": "Owner", "role": "admin"}
    assert client.post(f"/admin/people/{me['id']}", json={"role": "admin"}).status_code == 200


def test_staff_cannot_check_their_own_photo(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:  # noqa: F811
    """Someone else has to decide on a staff member's own photo."""
    monkeypatch.setattr(verify, "detect", lambda image: [{"name": "potted plant", "conf": 0.4, "box": [0, 0, 9, 9]}])
    item = post_action(client)
    with get_conn() as conn:
        conn.execute("UPDATE users SET role = 'staff' WHERE username = 'aarav'")
    assert client.post(f"/admin/review/{item['id']}", json={"decision": "approve"}).status_code == 403


def test_faked_addresses_do_not_avoid_the_owner_lock(client: TestClient) -> None:  # noqa: F811
    """Guessing the owner token from many claimed addresses still locks after a fixed number of tries."""
    for i in range(staff.ADMIN_MAX_FAILURES_ALL):
        client.get("/admin/review", headers={"X-Admin-Token": "guess", "X-Forwarded-For": f"10.0.0.{i}"})
    right = {"X-Admin-Token": settings.ADMIN_TOKEN, "X-Forwarded-For": "10.9.9.9"}
    assert client.get("/admin/review", headers=right).status_code == 429


def test_report_from_sent_to_proof(client: TestClient, other: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:  # noqa: F811
    """A report is assigned, fixed, then closed by a proof photo taken at the spot."""
    monkeypatch.setattr(verify, "detect", lambda image: BOTTLES)
    sent = post_action(client, action_type="dumping_report", place="Behind the  canteen")
    spot = client.get("/hotspots").json()[0]
    assert spot["place"] is None and "typed_place" not in spot and spot["assigned_to"] is None and spot["open"]
    assert client.get("/me/actions").json()[0]["report_id"] == spot["id"]
    url = f"/admin/reports/{spot['id']}"
    assert client.post(url, json={"step": "assign", "team": "Block C"}).status_code == 403

    sign_up(other, "guard", role="staff")
    assert other.post(url, json={"step": "fixed"}).status_code == 409  # nobody was asked yet
    assert other.post(url, json={"step": "assign"}).status_code == 400  # no team
    assert other.get("/admin/reports").json()[0]["typed_place"] == "Behind the canteen"
    row = other.post(url, json={"step": "assign", "team": "Block C cleaning team", "days": 2, "place": "Canteen"}).json()
    assert client.get("/hotspots").json()[0]["place"] == "Canteen"
    assert row["assigned_to"] == "Block C cleaning team" and row["due_at"] > row["assigned_at"]
    assert other.post(url, json={"step": "fixed"}).json()["fixed_at"] and client.get("/hotspots").json()[0]["open"]

    far = post_action(client, seed=8, action_type="cleanup", report_id=spot["id"], lat=settings.LAT + 0.003)
    assert far["status"] == "rejected" and verify.REASON_FAR in far["reasons"]
    calls = iter([[], BOTTLES])  # the new photo is clean, the report's own photo is not
    monkeypatch.setattr(verify, "detect", lambda image: next(calls))
    assert post_action(client, seed=9, action_type="cleanup", report_id=spot["id"])["status"] == "approved"
    closed = client.get("/hotspots").json()[0]
    assert closed["open"] is False and closed["proof_url"] and closed["photo_url"] != closed["proof_url"]
    again = {"action_type": "cleanup", "report_id": spot["id"], "lat": settings.LAT, "lon": settings.LON,
             "client_time": datetime.now(timezone.utc).isoformat()}
    assert client.post("/actions", data=again, files={"photo": ("p.jpg", jpeg_bytes(12), "image/jpeg")}).status_code == 409

    assert other.post(url, json={"step": "reopen"}).json()["open"] is True
    assert other.post(url, json={"step": "remove"}).json()["removed"] is True
    assert client.get("/hotspots").json() == [] and client.get("/stats").json()["hotspots"]["reported"] == 0
    assert client.get("/me/actions").json()[-1]["points"] == 0 and sent["points"] == 2
    with get_conn() as conn:
        log = [tuple(r) for r in conn.execute("SELECT step, actor_name FROM report_log ORDER BY id").fetchall()]
    assert log == [("assign", "Guard"), ("fixed", "Guard"), ("reopen", "Guard"), ("remove", "Guard")]


def test_open_data_cannot_run_formulas(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:  # noqa: F811
    """A place name that starts like a formula is written as text in the CSV."""
    monkeypatch.setattr(verify, "detect", lambda image: BOTTLES)
    post_action(client, action_type="dumping_report")
    spot = client.get("/hotspots").json()[0]
    client.post(f"/admin/reports/{spot['id']}", json={"step": "rename", "place": "=HYPERLINK(1)"},
                headers={"X-Admin-Token": settings.ADMIN_TOKEN})
    assert ",'=HYPERLINK(1)," in client.get("/open-data/hotspots.csv").text


def test_sign_up_needs_the_bot_check(other: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """With the bot check on, an account needs a solved puzzle."""
    monkeypatch.setattr(security, "POW_REQUIRED", True)
    monkeypatch.setattr(security, "POW_BITS", 8)
    body = {"username": "diya", "password": PASSWORD, "name": "Diya", "institution_id": 1}
    assert other.post("/auth/register", json=body).status_code == 400
    puzzle = other.get("/challenge").json()
    solved = {**body, "pow_challenge": puzzle["challenge"], "pow_nonce": security.solve_pow(puzzle["challenge"], 8)}
    assert other.post("/auth/register", json=solved).status_code == 200
