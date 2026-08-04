from __future__ import annotations

from pathlib import Path
from typing import Literal

import yaml
from pydantic import BaseModel, Field


class StaticInstanceConfig(BaseModel):
    host: str
    port: int
    weight: int = 1


class StaticDiscoveryConfig(BaseModel):
    instances: list[StaticInstanceConfig] = Field(default_factory=list)


class NacosDiscoveryConfig(BaseModel):
    server_addresses: str = "127.0.0.1:8848"
    namespace: str = ""
    group: str = "DEFAULT_GROUP"
    service_name: str = "backend-service"
    username: str = "nacos"
    password: str = "nacos"
    cluster_name: str = "DEFAULT"


class DiscoveryConfig(BaseModel):
    mode: Literal["static", "nacos"] = "static"
    static: StaticDiscoveryConfig = Field(default_factory=StaticDiscoveryConfig)
    nacos: NacosDiscoveryConfig = Field(default_factory=NacosDiscoveryConfig)


class LoadBalancerConfig(BaseModel):
    strategy: Literal["round_robin", "weighted_round_robin"] = "round_robin"


class ProxyConfig(BaseModel):
    connect_timeout: float = 5.0
    read_timeout: float = 30.0
    max_retries: int = 3
    max_connections: int = 100
    max_keepalive_connections: int = 20
    keepalive_expiry: float = 30.0


class CircuitBreakerConfig(BaseModel):
    failure_threshold: int = 5
    recovery_timeout: int = 30
    half_open_max_requests: int = 1


class ProxyLoggingConfig(BaseModel):
    level: str = "INFO"
    json_format: bool = True


class MetricsConfig(BaseModel):
    enabled: bool = True
    path: str = "/metrics"


class ProxyAppConfig(BaseModel):
    discovery: DiscoveryConfig = Field(default_factory=DiscoveryConfig)
    load_balancer: LoadBalancerConfig = Field(default_factory=LoadBalancerConfig)
    proxy: ProxyConfig = Field(default_factory=ProxyConfig)
    circuit_breaker: CircuitBreakerConfig = Field(default_factory=CircuitBreakerConfig)
    logging: ProxyLoggingConfig = Field(default_factory=ProxyLoggingConfig)
    metrics: MetricsConfig = Field(default_factory=MetricsConfig)

    @classmethod
    def from_yaml(cls, path: str | Path) -> "ProxyAppConfig":
        with open(path, encoding="utf-8") as f:
            data = yaml.safe_load(f)
        proxy_data = data.get("proxy_agent", {})
        return cls(**proxy_data)