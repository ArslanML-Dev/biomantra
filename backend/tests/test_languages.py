"""More languages: each sentence is translated once, checked, and kept; and speech to text."""
import json
import re
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import genai, languages, main, store


@pytest.fixture
def client(fresh_db: Path, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    """A client with a Gemini key, no pauses, and a job that runs at once instead of in the background."""
    class Now:
        def __init__(self, target, args, **_) -> None:  # noqa: ANN001
            self.start = lambda: target(*args)
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(languages, "PAUSE_S", 0)
    monkeypatch.setattr(languages, "BUSY_S", (0,))
    monkeypatch.setattr(languages.threading, "Thread", Now)
    with TestClient(main.app) as test_client:
        yield test_client


def fake_tamil(calls: list, spoil: str = ""):  # noqa: ANN201
    """A Gemini that answers in Tamil letters and keeps gaps and numbers, except for one sentence."""
    def call(system: str, contents: list, *_: object) -> str:
        asked = json.loads(contents[0]["parts"][0]["text"])
        calls.append(asked)
        return json.dumps({i: "தவறு {9}" if s == spoil else "த " + " ".join(re.findall(r"\{\d+\}|\d+", s)) for i, s in asked.items()})
    return call


def test_words_are_translated_once(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """The first reader starts the work; the next ones get the kept words and cost no AI call."""
    calls: list = []
    monkeypatch.setattr(genai, "call_gemini", fake_tamil(calls))
    first = client.get("/lang/ta").json()
    assert first["ready"] is False and first["working"] is True
    used = len(calls)
    assert used == -(-len(languages.WANTED) // languages.BATCH)
    again = client.get("/lang/ta")
    assert again.json()["ready"] is True and len(again.json()["words"]) == len(languages.WANTED) and len(calls) == used
    assert "max-age=3600" in again.headers["Cache-Control"]
    assert client.get("/lang/xx").status_code == 422


def test_a_bad_translation_stays_english(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """A sentence that loses its gaps is tried twice, then left in English, and does not hold up the rest."""
    spoil, calls = languages.WANTED[3], []
    monkeypatch.setattr(genai, "call_gemini", fake_tamil(calls, spoil))
    client.get("/lang/ta")
    after = client.get("/lang/ta").json()
    assert after["ready"] is True and spoil not in after["words"]
    assert sum(spoil in c.values() for c in calls) == 2


def test_one_useless_answer_does_not_leave_forty_in_english(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """When a whole answer is unusable, its sentences are asked for again a few at a time."""
    calls: list = []
    good = fake_tamil(calls)
    monkeypatch.setattr(genai, "call_gemini", lambda *a: "{}" if len(json.loads(a[1][0]["parts"][0]["text"])) == languages.BATCH and not calls else good(*a))
    client.get("/lang/ta")
    assert len(client.get("/lang/ta").json()["words"]) == len(languages.WANTED)
    assert len(calls[-1]) <= languages.SMALL


def test_a_busy_moment_does_not_stop_the_work(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """The second model is asked at once, and if both are busy the same sentences are asked for again."""
    asked: list = []
    good = fake_tamil([])

    class Reply:
        def __init__(self, status_code: int, text: str = "") -> None:
            self.status_code = status_code
            self.json = lambda: {"candidates": [{"content": {"parts": [{"text": text}]}}]}

    def post(_method: str, url: str, json: dict, **_: object) -> Reply:
        asked.append(url.split("/models/")[1].split(":")[0])
        return Reply(429 if len(asked) == 1 else 503) if len(asked) <= 2 else Reply(200, good("", json["contents"]))
    monkeypatch.setattr(genai.outbound, "call", post)
    client.get("/lang/ta")
    assert asked[:3] == [genai.model_name(), genai.SECOND_MODEL, genai.model_name()]
    assert client.get("/lang/ta").json()["ready"] is True


def test_when_gemini_stops_the_language_rests(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """What was done is kept, and the next readers do not start it again at once."""
    calls: list = []

    def stops(system: str, contents: list, *rest: object) -> str:
        if calls:
            calls.append({})
            raise genai.GeminiError("HTTP 429")
        return fake_tamil(calls)(system, contents)
    monkeypatch.setattr(genai, "call_gemini", stops)
    client.get("/lang/ta")
    part = client.get("/lang/ta").json()
    assert len(part["words"]) == languages.BATCH and part["ready"] is False and len(calls) == 3


def test_one_new_sentence_does_not_hide_a_language(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """A language with nearly every sentence is ready to read, and the missing one is still added."""
    calls: list = []
    monkeypatch.setattr(genai, "call_gemini", fake_tamil(calls))
    languages.keep("ta", {s: "த" for s in languages.WANTED[1:]})
    first = client.get("/lang/ta")
    assert first.json()["ready"] is True and first.json()["working"] is True and "max-age=10" in first.headers["Cache-Control"]
    assert client.get("/lang/ta").json()["working"] is False and len(calls) == 1


@pytest.mark.parametrize(("source", "text", "ok"), [
    ("Call {0}", "{0} को कॉल करा", True), ("Call {0}", "कॉल करा", False), ("Call 112", "११२ ला कॉल करा", True),
    ("Call 112", "102 ला कॉल करा", False), ("Drink water", "Pani pya", False)])
def test_what_counts_as_good(source: str, text: str, ok: bool) -> None:
    """Gaps, numbers and letters must survive."""
    assert languages.good(source, text, "mr") is ok


def test_answers_in_the_readers_language(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """The assistant is told which language to use."""
    seen: list = []
    monkeypatch.setattr(genai, "call_gemini", lambda system, contents, **_: seen.append(contents[0]["parts"][0]["text"]) or "சரி")
    assert client.post("/ai/ask", json={"lang": "ta", "question": "காற்று எப்படி?"}).json()["answer"] == "சரி"
    assert "Tamil" in seen[0]


def test_speech_to_text(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """A WAV recording comes back as words; anything else is refused before Gemini hears it."""
    monkeypatch.setattr(genai, "call_gemini", lambda *_: '{"text": " காற்று "}')
    wav = b"RIFF\x00\x00\x00\x00WAVEfmt " + b"\x00" * 100
    assert client.post("/ai/hear?lang=ta", content=wav).json() == {"text": "காற்று"}
    assert client.post("/ai/hear", content=b"not sound").status_code == 400
    assert client.post("/ai/hear", content=b"0" * 700_001).status_code == 413
    store.clear()

    def down(*_: object) -> str:
        raise genai.GeminiError("HTTP 500")
    monkeypatch.setattr(genai, "call_gemini", down)
    assert client.post("/ai/hear", content=wav).status_code == 503
