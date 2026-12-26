"""Seeing, following and joining around a report (SPEC §9)."""
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from app import community, main, verify
from app.db import get_conn
from tests.test_accounts import BOTTLES
from tests.test_api import PASSWORD, client, post_action, sign_up  # noqa: F401 (client is a fixture)


@pytest.fixture
def spot(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> int:  # noqa: F811
    """A listed report sent by aarav; returns its id."""
    monkeypatch.setattr(verify, "detect", lambda image: BOTTLES)
    post_action(client, action_type="dumping_report")
    return client.get("/hotspots").json()[0]["id"]


def person(name: str, role: str = "member") -> TestClient:
    """A signed-in second browser."""
    browser = TestClient(main.app)
    sign_up(browser, name, role=role)
    return browser


def close(spot_id: int) -> None:
    """Mark the report clean directly in the database."""
    with get_conn() as conn:
        conn.execute("UPDATE hotspots SET cleaned_action_id = action_id, cleaned_at = '2026-12-26T10:00:00+00:00' WHERE id = ?",
                     (spot_id,))


def test_seeing_a_spot_counts_each_person_once(client: TestClient, spot: int) -> None:  # noqa: F811
    """Two taps count once, the sender is not counted twice, and a tap can be taken back."""
    url, body = f"/reports/{spot}/mark", {"kind": "seen"}
    assert TestClient(main.app).post(url, json=body).status_code == 401
    assert client.post(url, json=body).status_code == 409  # own report
    diya = person("diya")
    diya.post(url, json=body)
    answer = diya.post(url, json=body).json()
    assert answer["seen"] == 1 and set(answer["mine"]) == {"seen", "follow"}
    assert client.get("/hotspots").json()[0]["seen"] == 1
    assert diya.get("/me/marks").json() == {"marks": {str(spot): answer["mine"]}, "drives": [], "sent": []}
    assert client.get("/me/marks").json()["sent"] == [spot]
    assert diya.post(url, json={"kind": "seen", "on": False}).json()["seen"] == 0
    assert diya.post("/reports/999/mark", json=body).status_code == 404


def test_dirty_again_reaches_staff_and_clears_on_reopen(client: TestClient, spot: int) -> None:  # noqa: F811
    """Only a clean spot can be dirty again; reopening it starts the count over."""
    diya, guard = person("diya"), person("guard", "staff")
    url = f"/reports/{spot}/mark"
    assert diya.post(url, json={"kind": "dirty"}).status_code == 409
    close(spot)
    assert diya.post(url, json={"kind": "seen"}).status_code == 409
    assert diya.post(url, json={"kind": "dirty"}).json()["dirty"] == 1
    assert guard.get("/admin/reports").json()[0]["dirty_again"] == 1
    assert guard.post(f"/admin/reports/{spot}", json={"step": "reopen"}).json()["dirty_again"] == 0
    close(spot)
    assert client.get("/hotspots").json()[0]["dirty_again"] == 0


def test_clean_up_day(client: TestClient, spot: int) -> None:  # noqa: F811
    """Staff plan a day, people join, moving it keeps them, calling it off ends it."""
    diya, guard = person("diya"), person("guard", "staff")
    url = f"/admin/reports/{spot}/drive"
    soon = datetime.now(timezone.utc) + timedelta(days=2)
    assert diya.post(url, json={"starts_at": soon.isoformat()}).status_code == 403
    assert guard.post(url, json={}).status_code == 409
    for bad in (soon - timedelta(days=3), soon + timedelta(days=90)):
        assert guard.post(url, json={"starts_at": bad.isoformat()}).status_code == 400
    drive = guard.post(url, json={"starts_at": soon.isoformat(), "note": " Bring  gloves "}).json()["drive"]
    assert drive["note"] == "Bring gloves" and drive["going"] == 0
    join = f"/drives/{drive['id']}/join"
    assert diya.post(join, json={}).json() == {"going": 1, "joined": True}
    assert diya.post(join, json={}).json()["going"] == 1
    moved = guard.post(url, json={"starts_at": (soon + timedelta(hours=1)).isoformat()}).json()["drive"]
    assert moved["id"] == drive["id"] and moved["going"] == 1 and moved["starts_at"] > drive["starts_at"]
    assert diya.post(join, json={"on": False}).json()["going"] == 0
    assert guard.post(url, json={}).json()["drive"] is None
    assert diya.post(join, json={}).status_code == 404


def test_updates_go_to_the_sender_and_followers_only(client: TestClient, spot: int) -> None:  # noqa: F811
    """Each step is news for the sender and followers, not for strangers or the person who did it."""
    diya, guard, stranger = person("diya"), person("guard", "staff"), person("omar")
    diya.post(f"/reports/{spot}/mark", json={"kind": "follow"})
    guard.post(f"/reports/{spot}/mark", json={"kind": "follow"})
    guard.post(f"/admin/reports/{spot}", json={"step": "assign", "team": "Block C", "place": "Canteen"})
    guard.post(f"/admin/reports/{spot}", json={"step": "fixed"})
    news = diya.get("/me/updates").json()
    assert {(n["kind"], n["place"]) for n in news} == {("assign", "Canteen"), ("fixed", "Canteen")}
    assert len(client.get("/me/updates").json()) == 2
    assert stranger.get("/me/updates").json() == [] and guard.get("/me/updates").json() == []
    guard.post(f"/admin/reports/{spot}", json={"step": "remove"})
    assert diya.get("/me/updates").json() == []


def test_review_decision_is_news(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:  # noqa: F811
    """The sender hears what a person decided about an unsure photo."""
    monkeypatch.setattr(verify, "detect", lambda image: [{"name": "potted plant", "conf": 0.4, "box": [0, 0, 9, 9]}])
    item = post_action(client)
    person("guard", "staff").post(f"/admin/review/{item['id']}", json={"decision": "approve"})
    assert [(n["kind"], n["note"]) for n in client.get("/me/updates").json()] == [("approved", "4")]


def test_taps_are_limited_and_leave_with_the_account(client: TestClient, spot: int, monkeypatch: pytest.MonkeyPatch) -> None:  # noqa: F811
    """A script cannot tap for ever, and deleting an account takes its marks along."""
    diya = person("diya")
    diya.post(f"/reports/{spot}/mark", json={"kind": "seen"})
    monkeypatch.setattr(community, "TAPS_PER_USER_HOUR", 1)
    assert diya.post(f"/reports/{spot}/mark", json={"kind": "seen"}).status_code == 429
    assert diya.post("/me/delete", json={"password": PASSWORD}).status_code == 200
    assert client.get("/hotspots").json()[0]["seen"] == 0
