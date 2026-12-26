"""Shared memory: Redis when REDIS_URL is set (the live server), else this process. Holds caches and rate limits only."""
import json
import logging
import os
import threading
import time
import uuid
from collections import deque
from typing import Any, Callable

import redis

logger = logging.getLogger("biomantra")
REDIS_URL = os.getenv("REDIS_URL", "")
PREFIX = "biomantra:"  # other apps may share the same Redis
PAUSE_S = 30.0  # after a failure, work without Redis for this long
PUBLIC_SECONDS = 30  # how long the public lists are reused
PUBLIC = "public:"

_redis = redis.Redis.from_url(REDIS_URL, socket_timeout=0.5, socket_connect_timeout=0.5) if REDIS_URL else None
_off_until = 0.0
_local: dict[str, tuple[float, str]] = {}  # key -> (expires at, JSON)
_hits: dict[str, deque] = {}
_making: dict[str, threading.Lock] = {}
_guard = threading.Lock()


def _ask(job: Callable[[redis.Redis], Any], otherwise: Any = None) -> Any:
    """Run one Redis job. Redis is a helper: when it fails, the app goes on without it."""
    global _off_until
    if _redis is None or time.time() < _off_until:
        return otherwise
    try:
        return job(_redis)
    except redis.RedisError as err:
        _off_until = time.time() + PAUSE_S
        logger.warning("Redis did not answer: %s", type(err).__name__)
        return otherwise


def status() -> str:
    """For /health: "redis", or "memory" when there is none or it is down."""
    return "redis" if _ask(lambda r: r.ping()) else "memory"


def get(key: str) -> Any:
    """A saved value, or None."""
    text = _ask(lambda r: r.get(PREFIX + key))
    if text is None:
        expires, text = _local.get(key, (0.0, None))
        if expires < time.time():
            return None
    return json.loads(text)


def put(key: str, value: Any, seconds: float) -> None:
    """Save a JSON value for a while, here and in Redis."""
    text = json.dumps(value)
    with _guard:
        if len(_local) > 500:  # forget old entries so memory stays small
            for old in [k for k, (expires, _) in _local.items() if expires < time.time()] or list(_local)[:100]:
                _local.pop(old, None)
        _local[key] = (time.time() + seconds, text)
    _ask(lambda r: r.set(PREFIX + key, text, px=int(seconds * 1000)))


def once(key: str, make: Callable[[], Any]) -> Any:
    """Run make() for one caller at a time per key, so a crowd does not all do the same slow work."""
    with _guard:
        if len(_making) > 1000:  # keys can hold a place, so forget the ones nobody is waiting for
            for old in [k for k, held in _making.items() if not held.locked()]:
                _making.pop(old)
        lock = _making.setdefault(key, threading.Lock())
    with lock:
        return make()


def cached_public(key: str, make: Callable[[], Any]) -> Any:
    """A public list from the cache, or made once and kept for PUBLIC_SECONDS."""
    key = PUBLIC + key
    if PUBLIC_SECONDS <= 0:
        return make()

    def look_again() -> Any:
        value = get(key)  # the caller before us may have just made it
        if value is None:
            value = make()
            put(key, value, PUBLIC_SECONDS)
        return value
    value = get(key)
    return value if value is not None else once(key, look_again)


def forget_public() -> None:
    """Drop the public lists after a change, so the next visitor sees it."""
    with _guard:
        for key in [k for k in _local if k.startswith(PUBLIC)]:
            _local.pop(key, None)

    def drop(r: redis.Redis) -> None:
        if keys := list(r.scan_iter(f"{PREFIX}{PUBLIC}*", count=200)):
            r.delete(*keys)
    _ask(drop)


def add_hit(key: str, limit: int, window_s: float) -> bool:
    """Count one hit in a sliding window; False (and not counted) when the limit is reached."""
    now = time.time()

    def in_redis(r: redis.Redis) -> bool:
        name = f"{PREFIX}hits:{key}"
        pipe = r.pipeline()
        pipe.zremrangebyscore(name, 0, now - window_s)
        pipe.zcard(name)
        if pipe.execute()[1] >= limit:
            return False
        pipe.zadd(name, {f"{now}:{uuid.uuid4().hex[:8]}": now})
        pipe.expire(name, int(window_s) + 1)
        pipe.execute()
        return True
    answer = _ask(in_redis)
    if answer is not None:
        return answer
    with _guard:
        hits = _hits.setdefault(key, deque())
        while hits and now - hits[0] > window_s:
            hits.popleft()
        if len(hits) >= limit:
            return False
        hits.append(now)
        if len(_hits) > 5000:  # forget idle clients so memory stays small
            for old in [k for k, v in _hits.items() if not v or now - v[-1] > 3600][:1000]:
                _hits.pop(old, None)
    return True


def count_hits(key: str, window_s: float) -> int:
    """How many hits are in the window (does not add one)."""
    now = time.time()
    answer = _ask(lambda r: r.zcount(f"{PREFIX}hits:{key}", now - window_s, "+inf"))
    return answer if answer is not None else sum(1 for t in tuple(_hits.get(key, ())) if now - t <= window_s)


def first_use(key: str, seconds: int) -> bool:
    """True the first time this key is seen within the given time."""
    answer = _ask(lambda r: bool(r.set(f"{PREFIX}used:{key}", 1, nx=True, ex=seconds)))
    if answer is not None:
        return answer
    with _guard:
        if _local.get(f"used:{key}", (0.0, ""))[0] > time.time():
            return False
        _local[f"used:{key}"] = (time.time() + seconds, "1")
    return True


def clear() -> None:
    """Empty this process's copy (between tests)."""
    _local.clear()
    _hits.clear()
