"""Persist latest samples, baselines, and force history across restarts."""

from __future__ import annotations

import json
import os
import tempfile
from collections import deque
from datetime import datetime
from pathlib import Path

from .baselines import BaselineStore
from .history import HistoryStore
from .models import MetricSample


def save_state(
    path: Path,
    latest: dict[str, MetricSample],
    baselines: BaselineStore,
    history: HistoryStore,
) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "latest": {
            metric_id: sample.model_dump(mode="json")
            for metric_id, sample in latest.items()
        },
        "baselines": {
            metric_id: list(values)
            for metric_id, values in baselines.samples.items()
        },
        "history": {
            str(slot): [[ts.isoformat(), force] for ts, force in events]
            for slot, events in history.events.items()
        },
    }
    fd, tmp_name = tempfile.mkstemp(
        suffix=".tmp",
        prefix=f"{path.stem}.",
        dir=path.parent,
    )
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            json.dump(payload, handle, indent=2)
            handle.flush()
            os.fsync(handle.fileno())
        Path(tmp_name).replace(path)
    except Exception:
        Path(tmp_name).unlink(missing_ok=True)
        raise


def load_state(
    path: Path,
    latest: dict[str, MetricSample],
    baselines: BaselineStore,
    history: HistoryStore,
) -> int:
    if not path.exists():
        return 0

    payload = json.loads(path.read_text())
    latest.clear()
    for metric_id, raw in (payload.get("latest") or {}).items():
        latest[metric_id] = MetricSample.model_validate(raw)

    baselines.samples.clear()
    for metric_id, values in (payload.get("baselines") or {}).items():
        baselines.samples[metric_id] = deque(
            (float(v) for v in values),
            maxlen=baselines.max_samples,
        )

    history.events.clear()
    for slot, events in (payload.get("history") or {}).items():
        history.events[int(slot)] = deque(
            (
                (datetime.fromisoformat(ts.replace("Z", "+00:00")), float(force))
                for ts, force in events
            ),
            maxlen=HistoryStore.MAX_EVENTS,
        )

    return len(latest)
