from datetime import datetime, timezone
from contextlib import asynccontextmanager
import threading

from pathlib import Path

from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .config import (
    ALERT_THRESHOLD,
    BASELINE_MAX_SAMPLES,
    CYCLE_SECONDS,
    FLAT_THRESHOLD,
    HABMON_DASHBOARD_URL,
    HABMON_POLL_SECONDS,
    HABMON_SYNC_ENABLED,
    HOST_SYNC_ENABLED,
    LIVE_METRIC_PREFIXES,
    META_SYNC_ENABLED,
    REGISTRY_PATH,
    RENDER_VECTORS_DEFAULT,
    SAMPLE_STALE_SECONDS,
    SLOT_COUNT_DEFAULT,
    STATE_PATH,
)
from .models import (
    HeartbeatEntry,
    MetricBatch,
    MetricSample,
    OracleHeartbeat,
    OraclePoint,
    OracleState,
)
from .registry import SlotRegistry
from .baselines import BaselineStore
from .history import HistoryStore
from .force import compute_force
from .pm_health import compute_pm_health_force, pm_kind_from_metric_id
from .persistence import load_state, save_state
from .habmon_sync import build_samples as build_habmon_samples, fetch_dashboard
from .meta_sync import build_samples as build_meta_samples

registry = SlotRegistry(REGISTRY_PATH)
baselines = BaselineStore(max_samples=BASELINE_MAX_SAMPLES)
history = HistoryStore()
latest: dict[str, MetricSample] = {}
_stop_host_poll = threading.Event()
_persist_lock = threading.Lock()


def _persist() -> None:
    with _persist_lock:
        save_state(STATE_PATH, latest, baselines, history)


def _ingest_samples(samples: list[MetricSample]) -> int:
    accepted = 0
    for sample in samples:
        try:
            _process_sample(sample)
            accepted += 1
        except HTTPException:
            continue
    if accepted:
        _persist()
    return accepted


def _sync_habmon() -> int:
    if not HABMON_SYNC_ENABLED:
        return 0
    try:
        dashboard = fetch_dashboard(HABMON_DASHBOARD_URL)
        samples = build_habmon_samples(dashboard)
    except OSError:
        return 0
    return _ingest_samples(samples)


def _sync_host_local() -> int:
    if not HOST_SYNC_ENABLED:
        return 0
    try:
        from .host_sync import build_samples as build_host_samples

        samples = build_host_samples()
    except OSError:
        return 0
    return _ingest_samples(samples)


def _sync_meta() -> int:
    if not META_SYNC_ENABLED:
        return 0
    try:
        samples = build_meta_samples()
    except OSError:
        return 0
    return _ingest_samples(samples)


def _sync_host() -> tuple[int, int, int]:
    return _sync_habmon(), _sync_host_local(), _sync_meta()


def _host_poll_loop() -> None:
    while not _stop_host_poll.wait(HABMON_POLL_SECONDS):
        _sync_host()


@asynccontextmanager
async def lifespan(app: FastAPI):
    registry.load()
    load_state(STATE_PATH, latest, baselines, history)
    _sync_host()
    if HABMON_SYNC_ENABLED or HOST_SYNC_ENABLED or META_SYNC_ENABLED:
        threading.Thread(target=_host_poll_loop, daemon=True).start()
    yield
    _stop_host_poll.set()
    _persist()


app = FastAPI(title="Oracle Ring Engine", lifespan=lifespan)

WEB_DIST = Path(__file__).resolve().parent.parent.parent / "web" / "dist"


def _host_label_for_binding(binding) -> str | None:
    for sector in registry.sectors:
        if binding.sector_id and sector.id == binding.sector_id:
            return sector.label
    for sector in registry.sectors:
        if binding.host_id and sector.host_id == binding.host_id:
            return sector.label
    return binding.host_id


def _format_alert_headline(point: OraclePoint) -> str:
    parts: list[str] = []
    if point.host_label:
        parts.append(point.host_label.upper())
    if point.layer in ("container", "service", "process"):
        parts.append(point.layer.upper())
    parts.append(point.label.upper())
    return " · ".join(parts)


def _monitor_type_for(binding, sample: MetricSample | None) -> str:
    if sample and sample.source:
        src = sample.source
        if src.startswith("habmon-"):
            return "habmon-sync"
        if src.startswith("meta-"):
            return "meta-sync"
        if binding.host_id == "node3" and src.startswith("host-"):
            return "hub-host-sync"
        if src.startswith("host-"):
            return "host-agent"
        return src

    metric_id = binding.metric_id or ""
    if metric_id.startswith("habmon."):
        return "habmon-sync"
    if metric_id.startswith("meta."):
        return "meta-sync"
    if metric_id.startswith("host."):
        return "hub-host-sync" if binding.host_id == "node3" else "host-agent"
    return "unknown"


def _monitor_line_for(binding, sample: MetricSample | None, host_label: str | None) -> str:
    monitor_type = _monitor_type_for(binding, sample)
    host = host_label or binding.host_id or "unknown"
    layer = binding.layer or "metric"
    label = binding.label or binding.metric_id or f"slot-{binding.slot}"
    return f"{monitor_type} · {host} · {layer} · {label}"


def _heartbeat_status(sample: MetricSample | None, now: datetime) -> tuple[str, float | None, float]:
    if not sample:
        return "missing", None, 0.0
    age = (now - sample.ts).total_seconds()
    confidence = max(0.0, min(1.0, 1.0 - age / SAMPLE_STALE_SECONDS))
    if age > SAMPLE_STALE_SECONDS:
        return "stale", age, confidence
    return "fresh", age, confidence


def _direction_for_force(force: float) -> str:
    if force > 0.03:
        return "outward"
    if force < -0.03:
        return "inward"
    return "flat"


def _should_include_point(
    binding,
    sample: MetricSample | None,
    current_force: float,
    pressure: float,
    now: datetime,
) -> bool:
    if abs(current_force) > FLAT_THRESHOLD or pressure > FLAT_THRESHOLD:
        return True
    if not sample or not binding.metric_id:
        return False
    if not binding.metric_id.startswith(LIVE_METRIC_PREFIXES):
        return False
    age = (now - sample.ts).total_seconds()
    return age <= SAMPLE_STALE_SECONDS


def _compute_metric_force(binding, sample: MetricSample) -> float:
    pm_kind = pm_kind_from_metric_id(binding.metric_id)
    if pm_kind:
        return compute_pm_health_force(sample.value, pm_kind, binding.weight)

    baseline, stddev = baselines.get(
        sample.metric_id,
        reference_value=binding.reference_value,
    )
    return compute_force(
        current=sample.value,
        baseline=baseline,
        stddev=stddev,
        weight=binding.weight,
        policy=binding.direction_policy,
    )


def _process_sample(sample: MetricSample) -> dict:
    binding = registry.get_by_metric(sample.metric_id)
    if not binding:
        raise HTTPException(status_code=404, detail="Metric is not assigned to a slot")

    if sample.slot != binding.slot:
        raise HTTPException(
            status_code=422,
            detail=f"Slot mismatch: sample slot {sample.slot} != registry slot {binding.slot}",
        )

    latest[sample.metric_id] = sample
    baselines.add(sample.metric_id, sample.value)
    baseline, stddev = baselines.get(
        sample.metric_id,
        reference_value=binding.reference_value,
    )

    force = _compute_metric_force(binding, sample)

    history.add_force(sample.ts, binding.slot, force)

    return {
        "ok": True,
        "metric_id": sample.metric_id,
        "slot": binding.slot,
        "baseline": baseline,
        "stddev": stddev,
        "force": force,
    }


@app.post("/metrics/sample")
def ingest_sample(sample: MetricSample):
    result = _process_sample(sample)
    _persist()
    return result


@app.post("/metrics/batch")
def ingest_batch(batch: MetricBatch):
    results = []
    errors = []
    for sample in batch.samples:
        try:
            results.append(_process_sample(sample))
        except HTTPException as exc:
            errors.append({"metric_id": sample.metric_id, "detail": exc.detail})
    if results:
        _persist()
    return {
        "ok": len(errors) == 0,
        "accepted": len(results),
        "errors": errors,
        "results": results,
    }


@app.get("/oracle/state", response_model=OracleState)
def get_oracle_state(
    window: str = Query(default="realtime", pattern="^(realtime|1h|24h|7d|30d)$"),
):
    now = datetime.now(timezone.utc)
    points: list[OraclePoint] = []

    live_contributions: list[float] = []

    for binding in registry.get_assigned():

        sample = latest.get(binding.metric_id)
        current_force = 0.0
        confidence = 0.5
        point_value: float | None = None
        point_unit: str | None = binding.unit
        point_baseline: float | None = binding.reference_value

        if sample:
            point_value = sample.value
            point_unit = sample.unit or binding.unit
            baseline, stddev = baselines.get(
                binding.metric_id,
                reference_value=binding.reference_value,
            )
            point_baseline = baseline
            current_force = _compute_metric_force(binding, sample)
            age = (now - sample.ts).total_seconds()
            confidence = max(0.0, min(1.0, 1.0 - age / 300.0))

        pressure = history.pressure(now, binding.slot, window)
        severity = max(abs(current_force), pressure)

        sample_fresh = (
            sample is not None
            and (now - sample.ts).total_seconds() <= SAMPLE_STALE_SECONDS
        )
        if sample_fresh or pressure > FLAT_THRESHOLD:
            live_contributions.append(severity)

        if _should_include_point(binding, sample, current_force, pressure, now):
            points.append(
                OraclePoint(
                    slot=binding.slot,
                    angle_deg=binding.angle_deg,
                    label=binding.label or binding.metric_id or f"slot-{binding.slot}",
                    current_force=current_force,
                    pressure=pressure,
                    confidence=confidence,
                    direction=_direction_for_force(current_force),
                    value=point_value,
                    unit=point_unit,
                    baseline=point_baseline,
                    metric_id=binding.metric_id,
                    host_id=binding.host_id,
                    host_label=_host_label_for_binding(binding),
                    sector_id=binding.sector_id,
                    layer=binding.layer,
                )
            )

    if live_contributions:
        instability = min(
            sum(live_contributions) / len(live_contributions),
            1.0,
        )
        stability = max(0.0, 1.0 - instability)
    else:
        stability = None

    headline = "AWAITING METRICS" if stability is None else "SYSTEM STABLE"
    alerting = [
        p for p in points
        if max(abs(p.current_force), p.pressure) >= ALERT_THRESHOLD
    ]
    if alerting:
        strongest = max(alerting, key=lambda p: max(abs(p.current_force), p.pressure))
        headline = f"DIVERGENCE: {_format_alert_headline(strongest)}"

    return OracleState(
        profile=registry.render_profile,
        slot_count=registry.slot_count or SLOT_COUNT_DEFAULT,
        render_vectors=registry.render_vectors or RENDER_VECTORS_DEFAULT,
        sector_size=registry.sector_size,
        window=window,
        headline=headline,
        stability=stability,
        confidence=0.9,
        cycle_seconds=CYCLE_SECONDS,
        alert_threshold=ALERT_THRESHOLD,
        updated_at=now,
        sectors=registry.sectors,
        points=points,
    )


@app.get("/oracle/heartbeat", response_model=OracleHeartbeat)
def get_oracle_heartbeat():
    now = datetime.now(timezone.utc)
    entries: list[HeartbeatEntry] = []

    for binding in registry.get_assigned():
        if not binding.metric_id:
            continue
        sample = latest.get(binding.metric_id)
        host_label = _host_label_for_binding(binding)
        status, age, confidence = _heartbeat_status(sample, now)
        entries.append(
            HeartbeatEntry(
                slot=binding.slot,
                angle_deg=binding.angle_deg,
                metric_id=binding.metric_id,
                label=binding.label or binding.metric_id,
                host_id=binding.host_id,
                host_label=host_label,
                sector_id=binding.sector_id,
                layer=binding.layer,
                unit=binding.unit,
                monitor_type=_monitor_type_for(binding, sample),
                monitor_line=_monitor_line_for(binding, sample, host_label),
                last_ts=sample.ts if sample else None,
                age_seconds=age,
                value=sample.value if sample else None,
                source=sample.source if sample else None,
                quality=sample.quality if sample else None,
                confidence=confidence,
                status=status,
            )
        )

    entries.sort(key=lambda entry: entry.slot)
    return OracleHeartbeat(
        updated_at=now,
        stale_after_seconds=SAMPLE_STALE_SECONDS,
        entries=entries,
    )


@app.get("/health")
def health():
    return {"ok": True, "assigned_slots": len(registry.get_assigned())}


@app.post("/admin/reload-registry")
def reload_registry():
    """Reload slot registry without restarting uvicorn."""
    registry.load()
    return {"ok": True, "assigned_slots": len(registry.get_assigned())}


@app.get("/")
def ring_ui():
    index = WEB_DIST / "index.html"
    if not index.is_file():
        raise HTTPException(status_code=503, detail="Web renderer not built — run: cd web && npm install && npm run build")
    return FileResponse(index)


@app.get("/spikes")
def spikes_ui():
    page = WEB_DIST / "spikes.html"
    if not page.is_file():
        raise HTTPException(status_code=503, detail="Spikes page not built — run: cd web && npm run build")
    return FileResponse(page)


if WEB_DIST.is_dir():
    assets = WEB_DIST / "assets"
    if assets.is_dir():
        app.mount("/assets", StaticFiles(directory=assets), name="ring_assets")
