"""GenAI tests: Gemini is always mocked (success, timeout, bad output, no key), never called for real."""
import json
from pathlib import Path

import pytest
import requests
from fastapi.testclient import TestClient

from app import genai, main

FACTS = {"pm25_now": 129, "pm25_tomorrow": 152.5,
         "reason": "Tomorrow looks Very poor mainly because recent PM2.5 has been high and weak wind is forecast."}
GOOD_BRIEF = {"headline": "Very poor air tomorrow: about 153 µg/m³",
              "summary": "PM2.5 is forecast around 153 µg/m³, which is Very poor. Weak wind keeps smoke close to the ground.",
              "actions": ["Skip the morning run.", "Wear an N95 outside.", "Keep hostel windows shut."],
              "eco_challenge": "Report any waste burning you see today (+2 points)."}


class FakeResp:
    """Minimal stand-in for requests.Response."""

    def __init__(self, status: int, payload: dict) -> None:
        self.status_code = status
        self._payload = payload

    def json(self) -> dict:
        """Return the stored JSON payload."""
        return self._payload


def gemini_text(text: str) -> FakeResp:
    """A Gemini generateContent response holding one text part."""
    return FakeResp(200, {"candidates": [{"content": {"parts": [{"text": text}]}}]})


@pytest.fixture
def client(fresh_db: Path, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    """TestClient with a Gemini key set, an empty brief cache and no rate-limit history."""
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    genai._brief_cache.clear()
    with TestClient(main.app) as test_client:
        yield test_client


def test_brief_from_gemini_is_validated_and_cached(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """A valid Gemini answer is returned once, then served from the cache without a second call."""
    calls: list[dict] = []

    def fake_post(url: str, **kwargs) -> FakeResp:
        calls.append({"url": url, **kwargs})
        return gemini_text("```json\n" + json.dumps(GOOD_BRIEF) + "\n```")

    monkeypatch.setattr(genai.requests, "post", fake_post)
    first = client.post("/ai/brief", json={"lang": "en", "facts": FACTS}).json()
    second = client.post("/ai/brief", json={"lang": "en", "facts": FACTS}).json()
    assert first["source"] == "gemini" and first["headline"] == GOOD_BRIEF["headline"]
    assert first["cached"] is False and second["cached"] is True and len(calls) == 1
    sent = json.loads(calls[0]["json"]["contents"][0]["parts"][0]["text"])
    assert sent["cpcb_category"] == "Very poor" and sent["pm25_tomorrow_24h_mean_ugm3"] == 152
    assert calls[0]["headers"]["x-goog-api-key"] == "test-key" and calls[0]["timeout"] == (5, genai.TIMEOUT_SECONDS)
    assert "not medical advice" in first["disclaimer"]


def test_brief_falls_back_on_timeout(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """A Gemini timeout gives the template brief, not an error."""
    def timeout(*args, **kwargs):
        raise requests.Timeout("slow")

    monkeypatch.setattr(genai.requests, "post", timeout)
    body = client.post("/ai/brief", json={"lang": "en", "facts": FACTS}).json()
    assert body["source"] == "offline" and "152 µg/m³ (Very poor)" in body["summary"]
    assert len(body["actions"]) >= 2


@pytest.mark.parametrize("bad", ["not json at all", json.dumps({"headline": "x"}),
                                 json.dumps({**GOOD_BRIEF, "actions": []})])
def test_brief_falls_back_on_bad_output(client: TestClient, monkeypatch: pytest.MonkeyPatch, bad: str) -> None:
    """Output that fails the schema is never shown; the template brief is used instead."""
    monkeypatch.setattr(genai.requests, "post", lambda *a, **k: gemini_text(bad))
    assert client.post("/ai/brief", json={"lang": "en", "facts": FACTS}).json()["source"] == "offline"


def test_brief_falls_back_on_http_error(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """A Gemini 429/500 also falls back."""
    monkeypatch.setattr(genai.requests, "post", lambda *a, **k: FakeResp(429, {}))
    assert client.post("/ai/brief", json={"lang": "en", "facts": FACTS}).json()["source"] == "offline"


def test_no_key_means_offline_without_network(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """Without GEMINI_API_KEY nothing is sent to Gemini, and Hindi templates are used."""
    monkeypatch.delenv("GEMINI_API_KEY")
    monkeypatch.setattr(genai.requests, "post", lambda *a, **k: pytest.fail("must not call Gemini"))
    body = client.post("/ai/brief", json={"lang": "hi", "facts": FACTS}).json()
    assert body["source"] == "offline" and "बहुत खराब" in body["summary"]
    assert client.get("/health").json()["genai"] == "offline"


def test_category_comes_from_the_number_not_the_client(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """A client cannot send its own category: it is derived from pm25_tomorrow on the server."""
    monkeypatch.delenv("GEMINI_API_KEY")
    body = client.post("/ai/brief", json={"facts": {**FACTS, "pm25_tomorrow": 20, "category": "Severe"}}).json()
    assert "(Good)" in body["summary"]


def test_ask_uses_gemini_with_history(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """The assistant sends the facts, earlier turns and the question, and returns Gemini's text."""
    seen: dict = {}

    def fake_post(url: str, **kwargs) -> FakeResp:
        seen.update(kwargs["json"])
        return gemini_text("Skip the run tomorrow; try indoor stretching instead.")

    monkeypatch.setattr(genai.requests, "post", fake_post)
    body = client.post("/ai/ask", json={"question": "Can I go running?", "facts": FACTS,
                                        "history": [{"role": "user", "text": "hi"},
                                                    {"role": "assistant", "text": "Hello!"}]}).json()
    assert body == {"answer": "Skip the run tomorrow; try indoor stretching instead.", "source": "gemini",
                    "model": genai.model_name()}
    assert seen["contents"][-1]["parts"][0]["text"] == "Can I go running?"
    assert [c["role"] for c in seen["contents"]] == ["user", "model", "user", "model", "user"]


def test_ask_offline_faq(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """Without a key the FAQ answers common questions with the real forecast numbers."""
    monkeypatch.delenv("GEMINI_API_KEY")
    body = client.post("/ai/ask", json={"question": "Should I wear a mask?", "facts": FACTS}).json()
    assert body["source"] == "offline" and "Very poor (152 µg/m³)" in body["answer"]
    points = client.post("/ai/ask", json={"question": "how many points for a sapling?"}).json()
    assert "+4" in points["answer"]


def test_ask_rate_limited(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """The 21st question from one IP in 10 minutes gets a 429."""
    monkeypatch.delenv("GEMINI_API_KEY")
    codes = [client.post("/ai/ask", json={"question": "points?"}).status_code for _ in range(21)]
    assert codes[:20] == [200] * 20 and codes[20] == 429


@pytest.mark.parametrize("body", [{"question": ""}, {"question": "x" * 401},
                                  {"question": "hi", "facts": {**FACTS, "pm25_tomorrow": -1}},
                                  {"question": "hi", "lang": "fr"}])
def test_ask_rejects_bad_input(client: TestClient, body: dict) -> None:
    """Empty/too-long questions, impossible numbers and unknown languages are 422."""
    assert client.post("/ai/ask", json=body).status_code == 422


def test_explain_env_offline_names_dominant_pollutant(monkeypatch) -> None:
    """Without a key, the explanation names the pollutant with the highest sub-index and gives 3 actions."""
    from fastapi.testclient import TestClient
    from app import main
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    facts = {"aqi": 180, "band": "Moderate", "uv": 4, "feels_like": 18, "humidity": 70,
             "readings": [{"key": "pm2_5", "value": 70, "index": 133}, {"key": "pm10", "value": 220, "index": 180},
                          {"key": "ozone", "value": 30, "index": 30}]}
    with TestClient(main.app) as client:
        out = client.post("/ai/explain-env", json={"lang": "en", "facts": facts}).json()
        assert out["source"] == "offline" and "PM10" in out["headline"] and len(out["do_now"]) == 3
        hi = client.post("/ai/explain-env", json={"lang": "hi", "facts": facts}).json()
        assert "PM10" in hi["headline"] and "AQI 180" in hi["points"][0]
        bad = client.post("/ai/explain-env", json={"lang": "en", "facts": {**facts, "readings": [{"key": "x", "value": 1, "index": 1}]}})
        assert bad.status_code == 422


HARD = "The over-exploited assessment units show a stage of extraction above 100 per cent of the annual extractable resource."


def test_plain_words(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """An expert's passage goes to Gemini as data, and the three parts come back."""
    sent: list[dict] = []
    reply = {"means": "People here pump out more water than the rain puts back.", "matters": "Wells go dry sooner.", "do": ["Save roof water."]}
    monkeypatch.setattr(genai.outbound, "call", lambda method, url, **kw: sent.append(kw["json"]) or gemini_text(json.dumps(reply)))
    assert client.post("/ai/plain", json={"lang": "ta", "text": HARD}).json() == reply
    passage = json.loads(sent[0]["contents"][0]["parts"][0]["text"])
    assert passage["passage"] == HARD and "Tamil" in passage["language"]


@pytest.mark.parametrize("text", ["not JSON", "{}", json.dumps({"means": "Too short", "matters": "", "do": []})])
def test_plain_words_never_guesses(client: TestClient, monkeypatch: pytest.MonkeyPatch, text: str) -> None:
    """A broken answer gives an error instead of a made-up meaning."""
    monkeypatch.setattr(genai.outbound, "call", lambda *a, **kw: gemini_text(text))
    assert client.post("/ai/plain", json={"text": HARD}).status_code == 503
