from __future__ import annotations

import itertools
import threading
from abc import ABC, abstractmethod
from typing import TYPE_CHECKING

import structlog

if TYPE_CHECKING:
    from .discovery import ServiceInstance

logger = structlog.get_logger(__name__)


class LoadBalancer(ABC):
    @abstractmethod
    def select(self, instances: list[ServiceInstance]) -> ServiceInstance | None:
        pass


class RoundRobinBalancer(LoadBalancer):
    def __init__(self) -> None:
        self._counter = itertools.count()
        self._lock = threading.Lock()

    def select(self, instances: list[ServiceInstance]) -> ServiceInstance | None:
        if not instances:
            return None
        with self._lock:
            idx = next(self._counter) % len(instances)
        return instances[idx]


class WeightedRoundRobinBalancer(LoadBalancer):
    def __init__(self) -> None:
        self._current_weights: dict[str, int] = {}
        self._lock = threading.Lock()

    def select(self, instances: list[ServiceInstance]) -> ServiceInstance | None:
        if not instances:
            return None
        with self._lock:
            total_weight = sum(i.weight for i in instances)
            if total_weight <= 0:
                return instances[0]
            for inst in instances:
                key = inst.address
                self._current_weights[key] = self._current_weights.get(key, 0) + inst.weight
            best = max(instances, key=lambda i: self._current_weights.get(i.address, 0))
            self._current_weights[best.address] -= total_weight
            return best


def create_balancer(strategy: str) -> LoadBalancer:
    if strategy == "weighted_round_robin":
        return WeightedRoundRobinBalancer()
    return RoundRobinBalancer()