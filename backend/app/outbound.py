"""Every request this server makes to another service goes through here: known hosts only, a time limit, a circuit breaker."""
import time
from typing import Any
from urllib.parse import urlsplit

import requests

ALLOWED_HOSTS = {"api.open-meteo.com", "air-quality-api.open-meteo.com", "generativelanguage.googleapis.com"}
FAILURES_TO_OPEN = 4
OPEN_S = 60.0
_failures: dict[str, int] = {}
_open_until: dict[str, float] = {}


class CircuitOpen(requests.ConnectionError):
    """The service failed several times in a row, so it is left alone for a minute and callers use their fallback."""


def call(method: str, url: str, timeout: float, **options: Any) -> requests.Response:
    """Send one request. Addresses never come from users; the host list makes sure of it, and redirects are not followed."""
    parts = urlsplit(url)
    if parts.scheme != "https" or parts.hostname not in ALLOWED_HOSTS:
        raise ValueError("this server may not contact that address")
    host = parts.hostname
    if time.time() < _open_until.get(host, 0):
        raise CircuitOpen(f"{host} is resting after repeated failures")
    try:
        resp = getattr(requests, method)(url, timeout=(5, timeout), allow_redirects=False, **options)
    except requests.RequestException:
        _record(host, ok=False)
        raise
    _record(host, ok=getattr(resp, "status_code", 200) < 500)
    return resp


def _record(host: str, ok: bool) -> None:
    """Count failures in a row; after enough of them, open the circuit. One success closes it."""
    _failures[host] = 0 if ok else _failures.get(host, 0) + 1
    if _failures[host] >= FAILURES_TO_OPEN:
        _open_until[host] = time.time() + OPEN_S
        _failures[host] = FAILURES_TO_OPEN - 1  # after the rest, one more failure opens it again


def resting() -> list[str]:
    """Services that are being left alone right now."""
    return [host for host, until in _open_until.items() if until > time.time()]


def clear() -> None:
    """Forget all failures (between tests)."""
    _failures.clear()
    _open_until.clear()
