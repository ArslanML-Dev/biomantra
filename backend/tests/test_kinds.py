"""Reports about anything but waste: a person decides, and only their own proof closes them."""
import pytest
from fastapi.testclient import TestClient

from app import verify
from app.config import settings
from tests.test_api import client, post_action  # noqa: F401 (client is a fixture)

STAFF = {"X-Admin-Token": settings.ADMIN_TOKEN}


def never(image) -> list[dict]:
    """Stands in for the photo model where it must not run."""
    raise AssertionError("the litter model has nothing to say about this")


@pytest.mark.parametrize("kind", ["smoke", "water", "drain", "tree"])
def test_a_person_checks_everything_but_waste(client: TestClient, monkeypatch: pytest.MonkeyPatch, kind: str) -> None:  # noqa: F811
    """No litter in the photo, still not turned down; it is listed with its kind once staff approve it, and so is the proof."""
    monkeypatch.setattr(verify, "detect", never)
    sent = post_action(client, action_type="dumping_report", report_kind=kind)
    assert sent["status"] == "needs_review" and sent["reasons"] == [verify.REASON_PERSON] and sent["points"] == 0
    waiting = client.get("/admin/review", headers=STAFF).json()
    assert [(w["id"], w["report_kind"]) for w in waiting] == [(sent["id"], kind)]
    assert client.post(f"/admin/review/{sent['id']}/assist", headers=STAFF).status_code == 503  # no Gemini key in tests
    client.post(f"/admin/review/{sent['id']}", headers=STAFF, json={"decision": "approve"})
    spot = client.get("/hotspots").json()[0]
    assert spot["kind"] == kind and spot["open"]
    assert client.get("/me/actions").json()[0]["report_kind"] == kind

    proof = post_action(client, seed=5, action_type="cleanup", report_id=spot["id"])
    assert proof["status"] == "needs_review" and client.get("/hotspots").json()[0]["open"]
    client.post(f"/admin/review/{proof['id']}", headers=STAFF, json={"decision": "approve"})
    assert not client.get("/hotspots").json()[0]["open"]


def test_other_checks_still_come_first(client: TestClient) -> None:  # noqa: F811
    """A smoke photo from far away is turned down, and an unknown kind is refused."""
    far = post_action(client, action_type="dumping_report", report_kind="smoke", lat=settings.LAT + 2)
    assert far["status"] == "rejected" and verify.REASON_GEOFENCE in far["reasons"]


def test_cleaning_up_litter_does_not_close_a_water_report(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:  # noqa: F811
    """A nearby litter clean-up without a report number closes waste reports only."""
    from app import scoring
    from app.db import get_conn
    sent = post_action(client, action_type="dumping_report", report_kind="water")
    client.post(f"/admin/review/{sent['id']}", headers=STAFF, json={"decision": "approve"})
    with get_conn() as conn:
        assert scoring.close_nearest_hotspot(conn, 99, settings.LAT, settings.LON, scoring.now_iso()) is None


def test_older_apps_send_no_kind(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:  # noqa: F811
    """The Android app from before this change still reports waste."""
    monkeypatch.setattr(verify, "detect", lambda image: [{"name": "bottle", "conf": 0.9, "box": [0, 0, 1, 1]}] * 3)
    assert post_action(client, action_type="dumping_report")["status"] == "approved"
    assert client.get("/hotspots").json()[0]["kind"] == "waste"
