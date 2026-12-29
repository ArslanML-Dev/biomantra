"""Speech to text for browsers that have none of their own (Firefox, Brave, the Android app). The sound is not kept."""
import base64
import logging

from fastapi import APIRouter, HTTPException, Request
from fastapi.concurrency import run_in_threadpool

from app import genai, security
from app.tongues import NAMES, Lang

logger = logging.getLogger("biomantra")
router = APIRouter()
MAX_BYTES = 700_000  # 20 seconds of 16 kHz mono sound

SYSTEM = """Write down exactly what is said in this short recording. The speaker is probably using {language}, or mixing it with English.
Use that language's own script. Do not answer, translate or add anything. If nobody speaks, return an empty text.
Return JSON: {{"text": "..."}}"""


@router.post("/ai/hear")
async def ai_hear(request: Request, lang: Lang = "en") -> dict:
    """A short WAV recording in, the words out."""
    size = request.headers.get("content-length", "")
    if not size.isdigit() or int(size) > MAX_BYTES:
        raise HTTPException(413, "That recording is too long.")
    sound = await request.body()
    if len(sound) > MAX_BYTES or sound[:4] != b"RIFF" or sound[8:12] != b"WAVE":
        raise HTTPException(400, "That is not a recording we can read.")
    return await run_in_threadpool(write_down, sound, lang, security.client_ip(request))


def write_down(sound: bytes, lang: str, ip: str) -> dict:
    """Ask Gemini for the words, within a limit per address and one for everyone together."""
    if not genai.allow(ip, "hear", limit=30) or not genai.allow("everyone", "hear", limit=120):
        raise HTTPException(429, "The microphone is busy. Please type instead.")
    parts = [{"inline_data": {"mime_type": "audio/wav", "data": base64.b64encode(sound).decode()}}]
    try:
        raw = genai.call_gemini(SYSTEM.format(language=NAMES[lang]), [{"role": "user", "parts": parts}], True, 300)
        return {"text": genai.Heard.model_validate_json(genai.strip_fences(raw)).text.strip()}
    except ValueError as err:
        raise HTTPException(502, "We couldn't make out the words. Please type instead.") from err
    except genai.GeminiError as err:
        logger.warning("speech to text failed: %s", err)
        raise HTTPException(503, "We can't listen right now. Please type instead.") from err
