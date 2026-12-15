"""GenAI layer (Gemini): a grounded daily air brief and an "Ask Bio Mantra" assistant.

Gemini only rewrites facts we pass in (forecast number, CPCB category, the SHAP reason); it never
gets to make up air-quality data. Without GEMINI_API_KEY, or when Gemini fails, times out or returns
bad output, the same endpoints answer from templates, so the app always works (source = "offline").
"""
import json
import logging
import os
import re
import time
from collections import OrderedDict, deque
from datetime import datetime, timedelta, timezone

import requests
from pydantic import BaseModel, Field, ValidationError

from app.forecast import CATEGORY_HI, DISCLAIMER, TIPS, pm25_to_category

logger = logging.getLogger("biomantra")

GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
DEFAULT_MODEL = "gemini-3.5-flash-lite"  # fastest, cheapest stable Flash-Lite model (Dec 2026)
TIMEOUT_SECONDS = 12.0
BRIEF_CACHE_SIZE = 256
IST = timezone(timedelta(hours=5, minutes=30))


class GeminiError(Exception):
    """Gemini is not configured, timed out, refused, or returned something unusable."""


# ---------- request / response shapes ----------
class Facts(BaseModel):
    """Forecast facts the website already shows; the category is re-derived here, never trusted."""

    pm25_now: float = Field(ge=0, le=2000, allow_inf_nan=False)
    pm25_tomorrow: float = Field(ge=0, le=2000, allow_inf_nan=False)
    reason: str = Field(default="", max_length=300)


class Brief(BaseModel):
    """What the model must return for the daily brief (validated before it reaches the user)."""

    headline: str = Field(min_length=3, max_length=110)
    summary: str = Field(min_length=10, max_length=480)
    actions: list[str] = Field(min_length=2, max_length=4)
    eco_challenge: str = Field(min_length=5, max_length=200)


class ChatTurn(BaseModel):
    """One earlier message in the assistant conversation."""

    role: str = Field(pattern="^(user|assistant)$")
    text: str = Field(max_length=1200)


# ---------- small helpers: cache, rate limit ----------
_brief_cache: "OrderedDict[tuple, dict]" = OrderedDict()
_hits: dict[tuple[str, str], deque] = {}


def allow(client: str, bucket: str, limit: int, window_s: float = 600.0) -> bool:
    """Sliding-window rate limit per client IP and endpoint (in memory; fine for one small server)."""
    now = time.time()
    hits = _hits.setdefault((client, bucket), deque())
    while hits and now - hits[0] > window_s:
        hits.popleft()
    if len(hits) >= limit:
        return False
    hits.append(now)
    if len(_hits) > 5000:  # forget idle clients so memory stays small
        for key in [k for k, v in _hits.items() if not v][:1000]:
            _hits.pop(key, None)
    return True


def api_key() -> str:
    """The Gemini key from the environment ('' means offline mode)."""
    return os.getenv("GEMINI_API_KEY", "").strip()


def model_name() -> str:
    """Model id, overridable with GEMINI_MODEL."""
    return os.getenv("GEMINI_MODEL", DEFAULT_MODEL).strip() or DEFAULT_MODEL


def grounding(facts: Facts, lang: str) -> dict:
    """The only data the model sees: numbers, the derived CPCB category and our SHAP reason."""
    category, tier, _ = pm25_to_category(facts.pm25_tomorrow)
    return {
        "place": "GL Bajaj campus area, Greater Noida, India",
        "date_tomorrow": (datetime.now(IST) + timedelta(days=1)).strftime("%A %d %B %Y"),
        "pm25_now_ugm3": round(facts.pm25_now),
        "pm25_tomorrow_24h_mean_ugm3": round(facts.pm25_tomorrow),
        "cpcb_category": category, "cpcb_category_hindi": CATEGORY_HI[category], "severity_tier_1_to_4": tier,
        "model_reason": facts.reason.strip() or None,
        "language": "Hindi (Devanagari)" if lang == "hi" else "English",
    }


# ---------- Gemini call ----------
def call_gemini(system: str, contents: list[dict], want_json: bool, max_tokens: int) -> str:
    """POST to Gemini generateContent and return the text, or raise GeminiError."""
    key = api_key()
    if not key:
        raise GeminiError("GEMINI_API_KEY is not set")
    config: dict = {"maxOutputTokens": max_tokens}
    if want_json:
        config["responseMimeType"] = "application/json"
    try:
        resp = requests.post(
            GEMINI_URL.format(model=model_name()),
            headers={"x-goog-api-key": key, "Content-Type": "application/json"},
            json={"systemInstruction": {"parts": [{"text": system}]}, "contents": contents,
                  "generationConfig": config},
            timeout=TIMEOUT_SECONDS,
        )
    except requests.RequestException as err:
        raise GeminiError(f"request failed: {type(err).__name__}") from err
    if resp.status_code != 200:
        raise GeminiError(f"HTTP {resp.status_code}")
    try:
        parts = resp.json()["candidates"][0]["content"]["parts"]
        text = "".join(p.get("text", "") for p in parts if not p.get("thought"))
    except (KeyError, IndexError, TypeError, ValueError) as err:
        raise GeminiError("unexpected response shape") from err
    if not text.strip():
        raise GeminiError("empty answer")
    return text.strip()


BRIEF_SYSTEM = """You write the daily air-quality brief inside Bio Mantra, a student app for a college campus in Greater Noida.
Use ONLY the JSON facts you are given. Never invent numbers, places, dates, weather or health statistics.
Mention the PM2.5 value and CPCB category exactly as given. Plain, warm, practical words for students; no hype, no emoji.
Health text is general awareness, not medical advice: never diagnose or name medicines.
Write everything in the requested language. Return JSON with exactly these keys:
headline: one line under 90 characters;
summary: 2-3 short sentences that explain tomorrow in plain words, using model_reason if present;
actions: 3 short, concrete things a student can do tomorrow, matched to the severity tier;
eco_challenge: one small eco-action for today that fits the app (plant a sapling, segregate waste, clean up a spot, or report illegal dumping), under 160 characters."""


def generate_brief(facts: Facts, lang: str) -> dict:
    """Gemini daily brief (cached per day, language and forecast), else the template brief."""
    g = grounding(facts, lang)
    key = (g["date_tomorrow"], lang, g["cpcb_category"], round(facts.pm25_tomorrow / 5), g["model_reason"])
    if key in _brief_cache:
        _brief_cache.move_to_end(key)
        return {**_brief_cache[key], "cached": True}
    if not api_key():
        return {**template_brief(facts, lang), "cached": False}
    try:
        raw = call_gemini(BRIEF_SYSTEM, [{"role": "user", "parts": [{"text": json.dumps(g, ensure_ascii=False)}]}],
                          want_json=True, max_tokens=700)
        brief = Brief.model_validate(json.loads(strip_fences(raw)))
        result = {**brief.model_dump(), "source": "gemini", "model": model_name()}
    except (GeminiError, ValidationError, ValueError) as err:
        logger.warning("Gemini brief fell back to template: %s", err)
        return {**template_brief(facts, lang), "cached": False}
    result["disclaimer"] = DISCLAIMER[1 if lang == "hi" else 0]
    _brief_cache[key] = result
    while len(_brief_cache) > BRIEF_CACHE_SIZE:
        _brief_cache.popitem(last=False)
    return {**result, "cached": False}


def strip_fences(text: str) -> str:
    """Remove ```json fences if a model adds them anyway."""
    return re.sub(r"^```(?:json)?\s*|\s*```$", "", text.strip())


ECO_CHALLENGES = {
    1: ("Clear air tomorrow: a good day to plant a sapling near your hostel and log it for +4 points.",
        "कल हवा साफ़ है: हॉस्टल के पास एक पौधा लगाएँ और +4 अंक पाएँ।"),
    2: ("Sort today's waste into dry and wet bins and log it for +2 points.",
        "आज का कचरा सूखे और गीले डिब्बे में अलग करें और +2 अंक पाएँ।"),
    3: ("Spot garbage being burnt or dumped? Report it in the app (+2) so it shows on the campus map.",
        "कचरा जलता या फेंका दिखे? ऐप में रिपोर्ट करें (+2), ताकि यह नक्शे पर दिखे।"),
    4: ("Skip outdoor work tomorrow. Today, report any waste burning nearby (+2): burning adds to the smog.",
        "कल बाहर का काम टालें। आज आसपास कचरा जलता दिखे तो रिपोर्ट करें (+2): इससे स्मॉग बढ़ता है।"),
}
MEANING = {
    1: ("Air like this is fine for almost everyone, including outdoor sport.",
        "ऐसी हवा लगभग सभी के लिए ठीक है, बाहर खेलना भी।"),
    2: ("Most people will be fine, but people with asthma, older people and children may feel it on long outdoor activity.",
        "ज़्यादातर लोग ठीक रहेंगे, पर दमा वाले, बुज़ुर्ग और बच्चे लंबे समय बाहर रहने पर असर महसूस कर सकते हैं।"),
    3: ("Many people may feel throat irritation or tiredness outdoors, so plan indoor time where you can.",
        "बाहर कई लोगों को गले में खराश या थकान हो सकती है, इसलिए जहाँ हो सके घर के अंदर रहें।"),
    4: ("Even healthy people can feel the effects, so keep time outdoors short and protected.",
        "स्वस्थ लोग भी असर महसूस कर सकते हैं, इसलिए बाहर कम और सुरक्षित रहें।"),
}
HEADLINES = {
    1: ("Clean air expected tomorrow", "कल हवा साफ़ रहने की उम्मीद"),
    2: ("Moderate air tomorrow: sensitive people take care", "कल हवा मध्यम: संवेदनशील लोग ध्यान रखें"),
    3: ("Poor air tomorrow: limit time outdoors", "कल हवा खराब: बाहर कम समय बिताएँ"),
    4: ("Very unhealthy air tomorrow: stay protected", "कल हवा बहुत खराब: खुद को बचाएँ"),
}


def template_brief(facts: Facts, lang: str) -> dict:
    """Offline brief built from the same tips the forecast card uses."""
    idx = 1 if lang == "hi" else 0
    category, tier, _ = pm25_to_category(facts.pm25_tomorrow)
    name = CATEGORY_HI[category] if lang == "hi" else category
    value = round(facts.pm25_tomorrow)
    summary = (f"कल PM2.5 का 24 घंटे का औसत लगभग {value} µg/m³ ({name}) रहने का अनुमान है।" if lang == "hi"
               else f"Tomorrow's 24-hour PM2.5 is forecast at about {value} µg/m³ ({name}).")
    summary += " " + MEANING[tier][idx]
    actions = [s.strip() for s in re.split(r"(?<=[.।])\s+", TIPS[tier][idx]) if s.strip()]
    if len(actions) < 2:
        actions.append("रोज़ सुबह ऐप में पूर्वानुमान देखें।" if lang == "hi" else "Check the forecast in the app each morning.")
    return {"headline": HEADLINES[tier][idx], "summary": summary, "actions": actions[:4],
            "eco_challenge": ECO_CHALLENGES[tier][idx], "source": "offline", "model": None,
            "disclaimer": DISCLAIMER[idx]}


# ---------- assistant ----------
ASK_SYSTEM = """You are the Bio Mantra assistant inside a student air-quality and eco-action app for a college campus in Greater Noida, India.
Facts you may use (JSON) are given first; never invent other numbers, forecasts or statistics. If you don't know, say so.
How the app works: a LightGBM model forecasts tomorrow's 24-hour mean PM2.5 and its CPCB category; SHAP explains why.
Students earn points for verified eco-actions photographed with the live camera: sapling +4, segregated waste +2, clean-up +5 (before and after photos), dumping report +2.
Each photo passes an anti-fraud gate (server time, 25 km geofence, duplicate-photo check), then a YOLOv8 check: confident = approved, unsure = human review, else rejected.
Verified dumping reports show as hotspots on the map until a verified clean-up. Weekly goal: 50 points per institution.
Scope: air quality, pollution, health awareness, eco-actions, and using this app. Politely decline anything else in one sentence.
Health: general awareness only, never a diagnosis or medicine; for breathing trouble tell them to see a doctor.
Style: short (under 120 words), friendly, concrete, plain text without markdown headings. Reply in the user's language (English or Hindi)."""


def answer(question: str, facts: Facts | None, history: list[ChatTurn], lang: str) -> dict:
    """Assistant reply from Gemini, else from the offline FAQ."""
    context = json.dumps(grounding(facts, lang) if facts else {"forecast": "not loaded yet"}, ensure_ascii=False)
    contents = [{"role": "user", "parts": [{"text": f"Facts: {context}"}]},
                {"role": "model", "parts": [{"text": "Understood. I will only use these facts."}]}]
    for turn in history[-6:]:
        contents.append({"role": "user" if turn.role == "user" else "model", "parts": [{"text": turn.text}]})
    contents.append({"role": "user", "parts": [{"text": question}]})
    if not api_key():
        return {"answer": offline_answer(question, facts, lang), "source": "offline", "model": None}
    try:
        text = call_gemini(ASK_SYSTEM, contents, want_json=False, max_tokens=400)
        return {"answer": text[:1500], "source": "gemini", "model": model_name()}
    except GeminiError as err:
        logger.warning("Gemini answer fell back to FAQ: %s", err)
        return {"answer": offline_answer(question, facts, lang), "source": "offline", "model": None}


# (keywords, english answer, hindi answer); {pm}, {cat} and {tip} are filled from the forecast
FAQ = [
    (("point", "score", "leader", "अंक", "लीडर"),
     "Points for verified actions: sapling +4, segregated waste +2, clean-up +5 (before and after photo), dumping report +2. Each institution aims for 50 points a week.",
     "सत्यापित कामों के अंक: पौधा +4, कचरा अलग करना +2, सफ़ाई +5 (पहले और बाद की फ़ोटो), कचरा रिपोर्ट +2। हर संस्थान का साप्ताहिक लक्ष्य 50 अंक है।"),
    (("verify", "fraud", "reject", "review", "approve", "जाँच", "रिजेक्ट"),
     "Every photo is checked in two steps: first the server time, a 25 km campus geofence and a duplicate-photo check; then a YOLOv8 model looks for the right objects. Confident results are approved, unsure ones go to a human reviewer.",
     "हर फ़ोटो दो चरणों में जाँची जाती है: पहले सर्वर का समय, 25 किमी का दायरा और डुप्लिकेट फ़ोटो जाँच; फिर YOLOv8 मॉडल सही चीज़ें देखता है। पक्का नतीजा मंज़ूर होता है, अनिश्चित नतीजा इंसान देखता है।"),
    (("mask", "n95", "मास्क"),
     "When the forecast is Poor or worse, a well-fitting N95 mask outdoors helps more than a cloth mask. Tomorrow is forecast {cat} ({pm} µg/m³).",
     "पूर्वानुमान खराब या उससे बुरा हो तो बाहर अच्छी तरह फ़िट N95 मास्क कपड़े के मास्क से बेहतर है। कल {cat} ({pm} µg/m³) का अनुमान है।"),
    (("run", "exercise", "jog", "walk", "outdoor", "cricket", "कसरत", "दौड़", "बाहर"),
     "Tomorrow is forecast {cat} at {pm} µg/m³. {tip}",
     "कल {cat}, {pm} µg/m³ का अनुमान है। {tip}"),
    (("why", "reason", "cause", "क्यों", "कारण"),
     "{reason} The model looks at recent PM2.5, wind, humidity, temperature, rain and the season.",
     "{reason} मॉडल हाल का PM2.5, हवा, नमी, तापमान, बारिश और मौसम देखता है।"),
    (("pm2.5", "pm 2.5", "aqi", "category", "cpcb"),
     "PM2.5 are fine particles under 2.5 micrometres that reach deep into the lungs. CPCB bands for the 24-hour mean: Good up to 30, Satisfactory 31-60, Moderately polluted 61-90, Poor 91-120, Very poor 121-250, Severe above 250 µg/m³.",
     "PM2.5 बहुत बारीक कण हैं जो फेफड़ों में गहरे जाते हैं। CPCB श्रेणियाँ (24 घंटे का औसत): अच्छी 30 तक, संतोषजनक 31-60, मध्यम 61-90, खराब 91-120, बहुत खराब 121-250, गंभीर 250 से ऊपर µg/m³।"),
]


def offline_answer(question: str, facts: Facts | None, lang: str) -> str:
    """Keyword FAQ used when Gemini is not available."""
    idx = 1 if lang == "hi" else 0
    q = question.lower()
    fill = {"pm": "?", "cat": "?", "tip": "", "reason": ""}
    if facts:
        category, tier, _ = pm25_to_category(facts.pm25_tomorrow)
        fill = {"pm": round(facts.pm25_tomorrow), "cat": CATEGORY_HI[category] if idx else category,
                "tip": TIPS[tier][idx], "reason": facts.reason}
    for keywords, en, hi in FAQ:
        if any(k in q for k in keywords):
            return (hi if idx else en).format(**fill).strip()
    return ("AI सहायक अभी ऑफ़लाइन है। आप अंक, फ़ोटो जाँच, मास्क, कसरत या कल की हवा के बारे में पूछ सकते हैं।" if idx else
            "The AI assistant is offline right now, so I can only answer common questions: try asking about points, "
            "photo checks, masks, exercising outdoors or why tomorrow's air looks the way it does.")
