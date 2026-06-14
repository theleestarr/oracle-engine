"""Synthetic metric generators for dev and tests."""

import random
from datetime import datetime, timezone

from .models import MetricSample


def synthetic_ping(
    metric_id: str = "network.gateway.ping_ms",
    slot: int = 10,
    spike_chance: float = 0.15,
) -> MetricSample:
    base = 20.0
    noise = random.random() * 10
    spike = 80.0 if random.random() > (1.0 - spike_chance) else 0.0
    return MetricSample(
        ts=datetime.now(timezone.utc),
        metric_id=metric_id,
        slot=slot,
        value=base + noise + spike,
        unit="ms",
        source="synthetic",
        quality=1.0,
    )


def synthetic_temperature(slot: int = 90, metric_id: str = "environment.node1.temperature_f") -> MetricSample:
    return MetricSample(
        ts=datetime.now(timezone.utc),
        metric_id=metric_id,
        slot=slot,
        value=68.0 + random.random() * 8,
        unit="F",
        source="synthetic",
        quality=1.0,
    )
