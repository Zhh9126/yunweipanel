from __future__ import annotations

import time
from typing import Any

import structlog
from fastapi import APIRouter, Request, Response
from prometheus_client import generate_latest, CONTENT_TYPE_LATEST

from ..smartproxy import (
    CircuitBreakerManager,
    ProxyAppConfig,
    SmartProxy,
    create_balancer,
    create_resolver,
    proxy_metrics,
    setup_proxy_logging,
)

logger = structlog.get_logger(__name__)

router = APIRouter(prefix="/api/proxy", tags=["proxy-agent"])

_proxy_instance: SmartProxy | None = None
_proxy_config: ProxyAppConfig | None = None
_resolver_instance = None


def init_proxy(config_path: str = "config.yaml") -> None:
    global _proxy_instance, _proxy_config, _resolver_instance

    _proxy_config = ProxyAppConfig.from_yaml(config_path)
    setup_proxy_logging(
        level=_proxy_config.logging.level,
        json_format=_proxy_config.logging.json_format,
    )

    _resolver_instance = create_resolver(_proxy_config)
    _resolver_instance.start()

    cb_manager = CircuitBreakerManager(
        failure_threshold=_proxy_config.circuit_breaker.failure_threshold,
        recovery_timeout=_proxy_config.circuit_breaker.recovery_timeout,
        half_open_max_requests=_proxy_config.circuit_breaker.half_open_max_requests,
    )
    balancer = create_balancer(_proxy_config.load_balancer.strategy)

    _proxy_instance = SmartProxy(
        config=_proxy_config,
        resolver=_resolver_instance,
        balancer=balancer,
        circuit_breaker_manager=cb_manager,
    )

    logger.info(
        "proxy_agent_initialized",
        mode=_proxy_config.discovery.mode,
        strategy=_proxy_config.load_balancer.strategy,
    )


async def shutdown_proxy() -> None:
    global _proxy_instance, _resolver_instance
    if _proxy_instance:
        await _proxy_instance.close()
    if _resolver_instance:
        _resolver_instance.stop()
    logger.info("proxy_agent_shutdown")


@router.get("/health")
async def proxy_health() -> dict[str, str]:
    return {"status": "ok", "module": "smartproxy"}


@router.get("/stats")
async def proxy_stats() -> dict[str, Any]:
    if _proxy_instance is None:
        return {"error": "proxy not initialized"}
    return _proxy_instance.get_stats()


@router.get("/metrics")
async def proxy_metrics_endpoint() -> Response:
    if _proxy_instance and hasattr(_proxy_instance, "_cb_manager"):
        states = _proxy_instance._cb_manager.get_all_states()
        proxy_metrics.update_circuit_breakers(states)
    body = generate_latest()
    return Response(content=body, media_type=CONTENT_TYPE_LATEST)


@router.post("/config/reload")
async def proxy_config_reload() -> dict[str, str]:
    try:
        new_config = ProxyAppConfig.from_yaml("config.yaml")
        global _proxy_config
        _proxy_config = new_config
        logger.info("proxy_config_reloaded")
        return {"status": "reloaded"}
    except Exception as exc:
        logger.exception("proxy_config_reload_failed")
        return {"status": "error", "detail": str(exc)}


@router.get("/instances")
async def list_instances() -> dict[str, Any]:
    if _resolver_instance is None:
        return {"instances": []}
    instances = _resolver_instance.get_instances()
    cb_states = _proxy_instance._cb_manager.get_all_states() if _proxy_instance else {}
    return {
        "instances": [
            {
                "address": i.address,
                "host": i.host,
                "port": i.port,
                "weight": i.weight,
                "circuit_state": cb_states.get(i.address, "closed").value
                if i.address in cb_states
                else "closed",
            }
            for i in instances
        ],
        "total": len(instances),
    }


@router.api_route(
    "/forward/{path:path}",
    methods=["GET", "POST", "PUT", "DELETE", "PATCH", "HEAD", "OPTIONS"],
)
async def proxy_forward(request: Request, path: str) -> Response:
    if _proxy_instance is None:
        return Response(content="Proxy agent not initialized", status_code=503)

    from starlette.datastructures import URL

    original_path = str(request.url.path)
    new_path = original_path.replace("/api/proxy/forward/", "/")
    scope = request.scope.copy()
    scope["path"] = new_path
    scope["raw_path"] = new_path.encode()

    modified_url = URL(
        scheme=request.url.scheme,
        netloc=request.url.netloc,
        path=new_path,
        query=request.url.query,
        fragment=request.url.fragment,
    )

    class _ModifiedRequest(Request):
        def __init__(self, scope, receive):
            super().__init__(scope, receive)

    modified_request = _ModifiedRequest(scope, request.receive)

    start = time.monotonic()
    try:
        response = await _proxy_instance.handle_request(modified_request)
        return response
    finally:
        duration = time.monotonic() - start
        proxy_metrics.observe_duration(backend="proxy", duration=duration)