"""Hub-local host agent sync using agent/configs/{host_id}.json."""

from __future__ import annotations

import sys
from datetime import datetime
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO))

from agent.collect import build_samples as _build_raw, load_config  # noqa: E402

from .config import HUB_AGENT_CONFIG_PATH
from .models import MetricSample


def build_samples(ts: datetime | None = None) -> list[MetricSample]:
    config = load_config(HUB_AGENT_CONFIG_PATH)
    raw = _build_raw(config, ts=ts)
    return [MetricSample(**item) for item in raw]
