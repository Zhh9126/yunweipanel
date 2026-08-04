from __future__ import annotations

import logging
import uuid
from contextvars import ContextVar
from typing import Any

import structlog
from fastapi import Request, Response
from prometheus_client import Counter, Gauge, Histogram
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint

trace_id_var: ContextVar[str] = ContextVar("trace_id", default="")


def setup_proxy_logging(level: str = "INFO", json_format: bool = True) -> None:
    shared_processors: list[Any] = [
        structlog.contextvars.merge_contextvars,
        structlog.stdlib.add_log_level,
        structlog.stdlib.add_logger_name,
        structlog.processors.TimeStamper(fmt="iso"),
        structlog.processors.StackInfoRenderer(),
        structlog.processors.format_exc_info,
        structlog.processors.UnicodeDecoder(),
        _inject_trace_id,
    ]

    if json_format:
        renderer = structlog.processors.JSONRenderer()
    else:
        renderer = structlog.dev.ConsoleRenderer()

    structlog.configure(
        processors=[
            *shared_processors,
            structlog.stdlib.ProcessorFormatter.wrap_for_formatter,
        ],
        logger_factory=structlog.stdlib.LoggerFactory(),
        wrapper_class=structlog.stdlib.BoundLogger,
        cache_logger_on_first_use=True,
    )

    formatter = structlog.stdlib.ProcessorFormatter(
        processors=[
            structlog.stdlib.ProcessorFormatter.remove_processors_meta,
            renderer,
        ],
    )

    handler = logging.StreamHandler()
    handler.setFormatter(formatter)
    proxy_logger = logging.getLogger("smartproxy")
    proxy_logger.handlers.clear()
    proxy_logger.addHandler(handler)
    proxy_logger.setLevel(level.upper())
    proxy_logger.propagate = False


def _inject_trace_id(
    logger: Any, method_name: str, event_dict: dict[str, Any]
) -> dict[str, Any]:
    tid = trace_id_var.get("")
    if tid:
        event_dict["trace_id"] = tid
    return event_dict


class TraceIdMiddleware(BaseHTTPMiddleware):
    async def dispatch(
        self, request: Request, call_next: RequestResponseEndpoint
    ) -> Response:
        tid = request.headers.get("x-request-id") or str(uuid.uuid4())
        trace_id_var.set(tid)
        response = await call_next(request)
        response.headers["X-Request-Id"] = tid
        return response


class ProxyMetrics:
    def __init__(self) -> None:
        self.request_total = Counter(
            "smartproxy_request_total",
            "Total proxy requests",
            ["status", "backend"],
        )
        self.request_duration = Histogram(
            "smartproxy_request_duration_seconds",
            "Request duration in seconds",
            ["backend"],
            buckets=(0.01, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0, 10.0, 30.0),
        )
        self.circuit_breaker_state = Gauge(
            "smartproxy_circuit_breaker_state",
            "Circuit breaker state: 0=closed, 1=half_open, 2=open",
            ["instance"],
        )
        self.active_instances = Gauge(
            "smartproxy_active_instances",
            "Number of active backend instances",
        )

    def record_request(
        self,
        status: str,
        backend: str,
        code: int | None = None,
        error_type: str | None = None,
    ) -> None:
        label = status
        if code:
            label = f"{status}_{code}"
        elif error_type:
            label = f"{status}_{error_type}"
        try:
            self.request_total.labels(status=label, backend=backend).inc()
        except ValueError:
            pass

    def observe_duration(self, backend: str, duration: float) -> None:
        try:
            self.request_duration.labels(backend=backend).observe(duration)
        except ValueError:
            pass

    def update_circuit_breakers(self, states: dict[str, Any]) -> None:
        state_map = {"closed": 0, "half_open": 1, "open": 2}
        for addr, state in states.items():
            val = state_map.get(state.value if hasattr(state, "value") else state, 0)
            try:
                self.circuit_breaker_state.labels(instance=addr).set(val)
            except ValueError:
                pass


proxy_metrics = ProxyMetrics()