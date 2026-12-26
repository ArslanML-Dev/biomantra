"""Two factor login: turning it on, signing in with codes, and never locking anyone out."""
import time

import pytest
from fastapi.testclient import TestClient

from app import db, twofactor
from app.config import settings
from app.db import get_conn
from tests.test_accounts import login, other  # noqa: F401 (other is a fixture)
from tests.test_api import PASSWORD, client, sign_up  # noqa: F401 (client is a fixture)

STAFF = {"X-Admin-Token": settings.ADMIN_TOKEN}


@pytest.fixture
def clock(monkeypatch: pytest.MonkeyPatch) -> list[float]:
    """A clock the test can move, so codes of later steps can be used without waiting."""
    now = [time.time()]
    monkeypatch.setattr(twofactor.time, "time", lambda: now[0])
    return now


def code_at(secret: str, clock: list[float]) -> str:
    """What the authenticator app shows right now."""
    return twofactor.totp(secret, int(clock[0]) // 30)


def turn_on(browser: TestClient, clock: list[float]) -> tuple[str, list[str]]:
    """Turn two factor login on; returns the key and the backup codes, one step later."""
    secret = browser.post("/me/2fa/start", json={"password": PASSWORD}).json()["secret"]
    codes = browser.post("/me/2fa/confirm", json={"code": code_at(secret, clock)}).json()["backup_codes"]
    clock[0] += 30
    return secret, codes


def test_codes_match_the_standard() -> None:
    """Test values from RFC 6238, appendix B (last six digits)."""
    key = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"
    assert [twofactor.totp(key, t // 30) for t in (59, 1111111109, 20000000000)] == ["287082", "081804", "353130"]


def test_accounts_without_it_sign_in_as_before(client: TestClient, other: TestClient) -> None:  # noqa: F811
    """It is off by default, and starting without confirming changes nothing."""
    assert client.get("/me/2fa").json() == {"on": False, "codes_left": 0}
    client.post("/me/2fa/start", json={"password": PASSWORD})
    assert login(other).status_code == 200 and login(other).json()["user"]["two_factor"] is False


def test_turning_on_needs_the_password_and_a_right_code(client: TestClient, other: TestClient, clock) -> None:  # noqa: F811
    """A borrowed phone or a wrong scan cannot turn it on; it cannot be started again while on."""
    assert other.post("/me/2fa/start", json={"password": PASSWORD}).status_code == 401
    assert client.post("/me/2fa/start", json={"password": "wrong-password"}).status_code == 401
    assert client.post("/me/2fa/confirm", json={"code": "123456"}).status_code == 409
    started = client.post("/me/2fa/start", json={"password": PASSWORD}).json()
    assert started["secret"] in started["uri"] and started["uri"].startswith("otpauth://totp/Bio%20Mantra%3Aaarav?")
    wrong = f"{(int(code_at(started['secret'], clock)) + 1) % 1_000_000:06d}"
    assert client.post("/me/2fa/confirm", json={"code": wrong}).status_code == 400
    _, codes = turn_on(client, clock)
    assert len(set(codes)) == 8 and client.get("/me/2fa").json() == {"on": True, "codes_left": 8}
    assert client.get("/me").json()["user"]["two_factor"] is True
    assert client.post("/me/2fa/start", json={"password": PASSWORD}).status_code == 409
    with get_conn() as conn:
        assert codes[0] not in str([tuple(r) for r in conn.execute("SELECT * FROM backup_codes").fetchall()])


def test_sign_in_asks_for_a_code_and_each_code_works_once(client: TestClient, other: TestClient, clock) -> None:  # noqa: F811
    """The password alone gives 428 and no cookie; a code or backup code cannot be used twice."""
    secret, codes = turn_on(client, clock)
    asked = login(other)
    assert asked.status_code == 428 and "set-cookie" not in asked.headers
    assert login(other, password="wrong-password", second_code=code_at(secret, clock)).status_code == 401
    code = code_at(secret, clock)
    assert login(other, second_code=f"{code[:3]} {code[3:]}").status_code == 200
    assert login(other, second_code=code).status_code == 401
    assert login(other, second_code=codes[0].lower()).status_code == 200
    assert login(other, second_code=codes[0]).status_code == 401
    assert client.get("/me/2fa").json()["codes_left"] == 7
    clock[0] += 300
    assert login(other, second_code=code).status_code == 401  # an old code


def test_wrong_codes_lock_the_name(client: TestClient, other: TestClient, clock) -> None:  # noqa: F811
    """Codes cannot be guessed: eight wrong ones lock the name, even for the right one."""
    secret, _ = turn_on(client, clock)
    for _ in range(8):
        assert login(other, second_code="AAAAA-AAAAA").status_code == 401
    assert login(other, second_code=code_at(secret, clock)).status_code == 429


def test_recovery_code_does_not_go_around_it(client: TestClient, other: TestClient, clock) -> None:  # noqa: F811
    """A forgotten password still needs the second step, and asking for it does not use up the recovery code."""
    recovery = sign_up(other, "diya")["recovery_code"]
    _, codes = turn_on(other, clock)
    body = {"username": "diya", "password": "new-long-password", "code": recovery}
    assert client.post("/auth/recover", json=body).status_code == 428
    assert client.post("/auth/recover", json={**body, "second_code": "BBBBB-BBBBB"}).status_code == 401
    assert client.post("/auth/recover", json={**body, "second_code": codes[1]}).status_code == 200


def test_turning_off_and_lost_phone(client: TestClient, other: TestClient, clock) -> None:  # noqa: F811
    """A backup code turns it off; an admin can turn it off for someone who lost everything."""
    _, codes = turn_on(client, clock)
    assert client.post("/me/2fa/off", json={"password": "wrong-password", "code": codes[0]}).status_code == 401
    assert client.post("/me/2fa/off", json={"password": PASSWORD, "code": "CCCCC-CCCCC"}).status_code == 401
    assert client.post("/me/2fa/off", json={"password": PASSWORD, "code": codes[0]}).status_code == 200
    assert login(other).status_code == 200 and client.get("/me/2fa").json() == {"on": False, "codes_left": 0}

    turn_on(client, clock)
    person = client.get("/me").json()["user"]["id"]
    assert client.post(f"/admin/people/{person}", json={"two_factor_off": True}).status_code == 403
    changed = client.post(f"/admin/people/{person}", json={"two_factor_off": True}, headers=STAFF).json()
    assert changed["user"]["two_factor"] is False and login(other).status_code == 200


def test_deleting_the_account_removes_the_key(client: TestClient, clock) -> None:  # noqa: F811
    """Nothing of two factor login stays behind."""
    turn_on(client, clock)
    assert client.post("/me/delete", json={"password": PASSWORD}).status_code == 200
    with get_conn() as conn:
        assert conn.execute("SELECT COUNT(*) FROM backup_codes").fetchone()[0] == 0
        assert conn.execute("SELECT COUNT(*) FROM users WHERE totp_secret IS NOT NULL").fetchone()[0] == 0


def test_postgres_tables_are_locked_and_queries_are_limited(client: TestClient) -> None:  # noqa: F811
    """On the live kind of database every table has row level security, and a stuck query is stopped."""
    if not db.DATABASE_URL:
        pytest.skip("Postgres only")
    with get_conn() as conn:
        rows = conn.execute("""SELECT relname, relrowsecurity FROM pg_class WHERE relkind = 'r'
                               AND relnamespace = current_schema()::regnamespace""").fetchall()
        assert len(rows) >= 11 and all(r["relrowsecurity"] for r in rows)
        assert conn.execute("SHOW statement_timeout").fetchone()[0] == "15s"
        conn.execute("DROP ROLE IF EXISTS biomantra_test_reader")
        conn.execute("CREATE ROLE biomantra_test_reader")
        conn.execute("GRANT SELECT ON users TO biomantra_test_reader")
        assert conn.execute("SELECT COUNT(*) FROM users").fetchone()[0] == 1
        conn.execute("SET LOCAL ROLE biomantra_test_reader")
        assert conn.execute("SELECT COUNT(*) FROM users").fetchone()[0] == 0  # another role sees no rows
        conn.execute("RESET ROLE")
        conn.execute("DROP OWNED BY biomantra_test_reader")
        conn.execute("DROP ROLE biomantra_test_reader")
