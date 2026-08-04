from __future__ import annotations

import asyncio
import time
from typing import TYPE_CHECKING, Any

import httpx
import structlog
from fastapi import Request, Response

from .circuit_breaker import CircuitBreakerManager
from .observability import proxy_metrics

if TYPE_CHECKING:
    from .discovery import BaseServiceResolver, ServiceInstance
    from .router import LoadBalancer
    from .settings import ProxyAppConfig

logger = structlog.get_logger(__name__)


class SmartProxy:
    def __init__(
        self,
        config: ProxyAppConfig,
        resolver: BaseServiceResolver,
        balancer: LoadBalancer,
        circuit_breaker_manager: CircuitBreakerManager,
    ) -> None:
        self._config = config
        self._resolver = resolver
        self._balancer = balancer
        self._cb_manager = circuit_breaker_manager
        self._clients: dict[str, httpx.AsyncClient] = {}
        self._client_lock = asyncio.Lock()

    async def _get_client(self, instance: ServiceInstance) -> httpx.AsyncClient:
        key = instance.address
        if key not in self._clients:
            async with self._client_lock:
                if key not in self._clients:
                    self._clients[key] = httpx.AsyncClient(
                        base_url=instance.base_url,
                        timeout=httpx.Timeout(
                            connect=self._config.proxy.connect_timeout,
                            read=self._config.proxy.read_timeout,
                            write=self._config.proxy.connect_timeout,
                            pool=self._config.proxy.connect_timeout,
                        ),
                        limits=httpx.Limits(
                            max_connections=self._config.proxy.max_connections,
                            max_keepalive_connections=self._config.proxy.max_keepalive_connections,
                            keepalive_expiry=self._config.proxy.keepalive_expiry,
                        ),
                    )
        return self._clients[key]

    async def handle_request(self, request: Request) -> Response:
        trace_id = request.headers.get("x-request-id", "")
        log = logger.bind(
            trace_id=trace_id,
            method=request.method,
            path=str(request.url.path),
            client_ip=request.client.host if request.client else "unknown",
        )

        instances = self._resolver.get_instances()
        if not instances:
            log.warning("no_instances_available")
            proxy_metrics.record_request(status="no_instances", backend="none")
            return Response(content="No backend instances available", status_code=503)

        tried: set[str] = set()
        last_exception: Exception | None = None

        for attempt in range(self._config.proxy.max_retries):
            available = [i for i in instances if i.address not in tried]
            healthy = [
                i for i in available if self._cb_manager.get(i.address).allow_request()
            ]
            candidates = healthy if healthy else available

            if not candidates:
                log.warning("all_instances_exhausted", attempts=attempt + 1)
                break

            target = self._balancer.select(candidates)
            if target is None:
                break

            tried.add(target.address)
            cb = self._cb_manager.get(target.address)
            log = log.bind(backend=target.address, attempt=attempt + 1)

            try:
                client = await self._get_client(target)
                headers = dict(request.headers)
                headers.pop("host", None)
                headers.pop("content-length", None)

                body = await request.body()

                resp = await client.request(
                    method=request.method,
                    url=str(request.url.path),
                    params=dict(request.query_params),
                    headers=headers,
                    content=body,
                )

                if resp.status_code >= 500:
                    cb.record_failure()
                    log.warning("backend_5xx", status_code=resp.status_code)
                    proxy_metrics.record_request(
                        status="5xx", backend=target.address, code=resp.status_code
                    )
                    last_exception = RuntimeError(f"Backend returned {resp.status_code}")
                    continue

                cb.record_success()
                proxy_metrics.record_request(
                    status="success", backend=target.address, code=resp.status_code
                )
                log.info("proxy_success", status_code=resp.status_code)

                response_headers = dict(resp.headers)
                for hop in ("transfer-encoding", "connection", "keep-alive"):
                    response_headers.pop(hop, None)

                return Response(
                    content=resp.content,
                    status_code=resp.status_code,
                    headers=response_headers,
                )

            except (httpx.TimeoutException, httpx.ConnectError) as exc:
                cb.record_failure()
                last_exception = exc
                log.warning("backend_error", error=str(exc))
                proxy_metrics.record_request(
                    status="error", backend=target.address, error_type=type(exc).__name__
                )
                continue

        log.error("proxy_failed_all_retries", error=str(last_exception))
        return Response(
            content=f"Bad Gateway: all retries exhausted ({last_exception})",
            status_code=502,
        )

    async def close(self) -> None:
        for addr, client in self._clients.items():
            try:
                await client.aclose()
                logger.info("client_closed", backend=addr)
            except Exception:
                logger.exception("client_close_error", backend=addr)
        self._clients.clear()

    def get_stats(self) -> dict[str, Any]:
        instances = self._resolver.get_instances()
        cb_states = self._cb_manager.get_all_states()
        return {
            "instances": [
                {
                    "address": i.address,
                    "weight": i.weight,
                    "circuit_state": cb_states.get(i.address, "closed").value
                    if i.address in cb_states
                    else "closed",
                }
                for i in instances
            ],
            "active_connections": len(self._clients),
            "total_instances": len(instances),
        }