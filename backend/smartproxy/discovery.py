from __future__ import annotations

import threading
from abc import ABC, abstractmethod
from typing import Any

import structlog

from .settings import ProxyAppConfig
from .settings import StaticInstanceConfig

logger = structlog.get_logger(__name__)


class ServiceInstance:
    __slots__ = ("host", "port", "weight", "metadata")

    def __init__(self, host: str, port: int, weight: int = 1, metadata: dict[str, Any] | None = None) -> None:
        self.host = host
        self.port = port
        self.weight = weight
        self.metadata = metadata or {}

    @property
    def address(self) -> str:
        return f"{self.host}:{self.port}"

    @property
    def base_url(self) -> str:
        return f"http://{self.host}:{self.port}"

    def __repr__(self) -> str:
        return f"ServiceInstance({self.host}:{self.port}, weight={self.weight})"

    def __eq__(self, other: object) -> bool:
        if not isinstance(other, ServiceInstance):
            return NotImplemented
        return self.host == other.host and self.port == other.port

    def __hash__(self) -> int:
        return hash((self.host, self.port))


class BaseServiceResolver(ABC):
    @abstractmethod
    def get_instances(self, service_name: str | None = None) -> list[ServiceInstance]:
        pass

    @abstractmethod
    def start(self) -> None:
        pass

    @abstractmethod
    def stop(self) -> None:
        pass


class StaticResolver(BaseServiceResolver):
    def __init__(self, instances: list[StaticInstanceConfig]) -> None:
        self._instances: list[ServiceInstance] = [
            ServiceInstance(host=i.host, port=i.port, weight=i.weight)
            for i in instances
        ]

    def get_instances(self, service_name: str | None = None) -> list[ServiceInstance]:
        return list(self._instances)

    def start(self) -> None:
        logger.info("static_resolver_started", instance_count=len(self._instances))

    def stop(self) -> None:
        pass


class NacosResolver(BaseServiceResolver):
    def __init__(self, config: ProxyAppConfig) -> None:
        self._config = config
        self._nacos_config = config.discovery.nacos
        self._instances: list[ServiceInstance] = []
        self._lock = threading.RLock()
        self._client: Any = None
        self._watcher_thread: threading.Thread | None = None
        self._stop_event = threading.Event()

    def get_instances(self, service_name: str | None = None) -> list[ServiceInstance]:
        with self._lock:
            return list(self._instances)

    def start(self) -> None:
        try:
            import nacos
        except ImportError:
            logger.error("nacos_sdk_not_installed")
            raise
        self._client = nacos.NacosClient(
            server_addresses=self._nacos_config.server_addresses,
            namespace=self._nacos_config.namespace or None,
            username=self._nacos_config.username,
            password=self._nacos_config.password,
        )
        self._refresh_instances()
        self._watcher_thread = threading.Thread(
            target=self._watch_loop, daemon=True, name="nacos-watcher"
        )
        self._watcher_thread.start()
        logger.info(
            "nacos_resolver_started",
            server=self._nacos_config.server_addresses,
            service=self._nacos_config.service_name,
        )

    def stop(self) -> None:
        self._stop_event.set()
        if self._watcher_thread and self._watcher_thread.is_alive():
            self._watcher_thread.join(timeout=5)
        logger.info("nacos_resolver_stopped")

    def _refresh_instances(self) -> None:
        if not self._client:
            return
        try:
            raw_instances = self._client.list_naming_instance(
                service_name=self._nacos_config.service_name,
                group_name=self._nacos_config.group,
                cluster_name=self._nacos_config.cluster_name,
                healthy_only=True,
            )
            hosts = raw_instances.get("hosts", [])
            new_instances: list[ServiceInstance] = []
            for h in hosts:
                new_instances.append(
                    ServiceInstance(
                        host=h["ip"],
                        port=h["port"],
                        weight=int(h.get("weight", 1)),
                        metadata=h.get("metadata", {}),
                    )
                )
            with self._lock:
                old_addrs = {i.address for i in self._instances}
                new_addrs = {i.address for i in new_instances}
                added = new_addrs - old_addrs
                removed = old_addrs - new_addrs
                self._instances = new_instances
            if added or removed:
                logger.info(
                    "nacos_instances_changed",
                    added=list(added),
                    removed=list(removed),
                    total=len(new_instances),
                )
        except Exception:
            logger.exception("nacos_refresh_failed")

    def _watch_loop(self) -> None:
        while not self._stop_event.is_set():
            try:
                if self._client:
                    self._client.subscribe(
                        service_name=self._nacos_config.service_name,
                        group_name=self._nacos_config.group,
                        cluster_name=self._nacos_config.cluster_name,
                        callback=self._on_nacos_event,
                    )
                    self._stop_event.wait(timeout=30)
                    self._client.unsubscribe(
                        service_name=self._nacos_config.service_name,
                        group_name=self._nacos_config.group,
                        callback=self._on_nacos_event,
                    )
            except Exception:
                logger.exception("nacos_watch_error")
                self._stop_event.wait(timeout=5)

    def _on_nacos_event(self, event: dict[str, Any]) -> None:
        logger.debug("nacos_event_received", event=event)
        self._refresh_instances()


def create_resolver(config: ProxyAppConfig) -> BaseServiceResolver:
    if config.discovery.mode == "static":
        return StaticResolver(config.discovery.static.instances)
    return NacosResolver(config)