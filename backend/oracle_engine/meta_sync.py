"""Hub meta metrics derived from local system state (no mock values)."""

from __future__ import annotations

import subprocess
from datetime import datetime, timezone

from .models import MetricSample

META_SLOTS = {
    "meta.oracle.build_status": (1023, "score", "meta-oracle"),
}


def _systemd_user_active(unit: str) -> float:
    try:
        proc = subprocess.run(
            ["systemctl", "--user", "is-active", unit],
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )
        return 1.0 if proc.stdout.strip() == "active" else 0.0
    except (OSError, subprocess.TimeoutExpired):
        return 0.0


def build_samples(ts: datetime | None = None) -> list[MetricSample]:
    now = ts or datetime.now(timezone.utc)
    samples: list[MetricSample] = []

    slot, unit, source = META_SLOTS["meta.oracle.build_status"]
    samples.append(
        MetricSample(
            ts=now,
            metric_id="meta.oracle.build_status",
            slot=slot,
            value=_systemd_user_active("oracle-stack.target"),
            unit=unit,
            source=source,
            quality=1.0,
        )
    )
    return samples
