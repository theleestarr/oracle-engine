"""Pull HAB-MON dashboard/latest and build Oracle MetricSample payloads."""

from __future__ import annotations

import json
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

from .models import MetricSample

DEFAULT_HABMON_URL = "http://127.0.0.1:1880/habmon/dashboard/latest"
MAP_PATH = Path(__file__).resolve().parent / "habmon_map.json"

_FALLBACK_MAP = {
    "enviro-01": {
        "environment": {
            "temperature_c": (230, "habmon.enviro-01.temperature_c", "C"),
        },
    },
}


def _load_map() -> dict:
    if MAP_PATH.is_file():
        return json.loads(MAP_PATH.read_text())
    return _FALLBACK_MAP


MAP = _load_map()


def fetch_dashboard(url: str = DEFAULT_HABMON_URL) -> dict:
    with urllib.request.urlopen(url, timeout=10) as resp:
        return json.loads(resp.read().decode())


def build_samples(dashboard: dict) -> list[MetricSample]:
    latest = dashboard.get("latest") or {}
    samples: list[MetricSample] = []

    for node_id, sensors in MAP.items():
        node_latest = latest.get(node_id) or {}
        for sensor, fields in sensors.items():
            reading = node_latest.get(sensor)
            if not reading or not reading.get("readings"):
                continue
            epoch = reading.get("received_at") or reading.get("timestamp")
            ts = datetime.fromtimestamp(float(epoch), tz=timezone.utc)
            for field, (slot, metric_id, unit) in fields.items():
                value = reading["readings"].get(field)
                if not isinstance(value, (int, float)):
                    continue
                samples.append(
                    MetricSample(
                        ts=ts,
                        metric_id=metric_id,
                        slot=slot,
                        value=float(value),
                        unit=unit,
                        source=f"habmon-{node_id}",
                        quality=1.0,
                    )
                )
    return samples
