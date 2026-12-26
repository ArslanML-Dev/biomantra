"""What the server is doing: one JSON log line per request, response times per address, and optional OpenTelemetry traces."""
import json
import logging
import os
import time
import uuid
from collections import deque
from datetime import datetime, timezone
from typing import Any

from fastapi import FastAPI, Request

access = logging.getLogger("biomantra.access")
KEEP = 500  # newest response times kept per address
STARTED = time.time()
_times: dict[str, deque] = {}
_errors: dict[str, int] = {}


class JsonLines(logging.Formatter):
    """One JSON object per line, so the host's log search can filter by field."""

    def format(self, record: logging.LogRecord) -> str:
        """The record as JSON; the extra fields of a request line are in record.fields."""
        line = {"at": datetime.fromtimestamp(record.created, timezone.utc).isoformat(timespec="milliseconds"),
                "level": record.levelname.lower(), "msg": record.getMessage(), **getattr(record, "fields", {})}
        if record.exc_info:
            line["error"] = self.formatException(record.exc_info)
        return json.dumps(line, ensure_ascii=False)


def set_up_logs() -> None:
    """Structured logs for our own loggers (called once at startup)."""
    logger = logging.getLogger("biomantra")
    if not logger.handlers:
        handler = logging.StreamHandler()
        handler.setFormatter(JsonLines())
        logger.addHandler(handler)
        logger.setLevel(logging.INFO)


def set_up_traces(app: FastAPI) -> None:
    """Send OpenTelemetry traces when OTEL_EXPORTER_OTLP_ENDPOINT is set; otherwise load nothing (the server has 512 MB)."""
    if not os.getenv("OTEL_EXPORTER_OTLP_ENDPOINT"):
        return
    from opentelemetry import trace
    from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
    from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor
    from opentelemetry.sdk.resources import Resource
    from opentelemetry.sdk.trace import TracerProvider
    from opentelemetry.sdk.trace.export import BatchSpanProcessor
    provider = TracerProvider(resource=Resource.create({"service.name": "biomantra-api"}))
    provider.add_span_processor(BatchSpanProcessor(OTLPSpanExporter()))
    trace.set_tracer_provider(provider)
    FastAPIInstrumentor.instrument_app(app, excluded_urls="health")


def finish(request: Request, status: int, started: float) -> str:
    """Record one finished request and return its id. No address, name or query is logged."""
    route = getattr(request.scope.get("route"), "path", "unmatched")  # /reports/{report_id}/mark, not each number
    name, took = f"{request.method} {route}", (time.perf_counter() - started) * 1000
    request_id = uuid.uuid4().hex[:12]
    _times.setdefault(name, deque(maxlen=KEEP)).append(took)
    if status >= 500:
        _errors[name] = _errors.get(name, 0) + 1
    if route != "/health" or status >= 500:
        access.info(name, extra={"fields": {"status": status, "ms": round(took, 1), "request_id": request_id}})
    return request_id


def percentile(values: list[float], share: float) -> float:
    """The value that this share of all values does not exceed."""
    ordered = sorted(values)
    return round(ordered[min(len(ordered) - 1, int(share * len(ordered)))], 1)


def numbers() -> dict[str, Any]:
    """Response times (ms) and server errors per address since the server started, slowest first."""
    rows = [{"name": name, "count": len(t), "p50": percentile(list(t), 0.5), "p95": percentile(list(t), 0.95),
             "errors": _errors.get(name, 0)} for name, t in list(_times.items())]
    return {"up_minutes": round((time.time() - STARTED) / 60), "routes": sorted(rows, key=lambda r: -r["p95"])}
