"""Collect node3 host, network, container, and process metrics for Oracle slots."""

from __future__ import annotations

import re
import subprocess
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable

from .models import MetricSample

DEFAULT_GATEWAY = "192.168.0.1"
DEFAULT_INTERNET = "1.1.1.1"

CONTAINERS = ("node3-adsb", "fpt-gateway")
PROC_UNITS = (
    ("proc.habmon-nodered.cpu_percent", 205, "%", "habmon-nodered.service", "cpu"),
    ("proc.habmon-nodered.rss_mb", 208, "MiB", "habmon-nodered.service", "rss"),
    ("proc.oracle-engine.cpu_percent", 211, "%", "oracle-engine.service", "cpu"),
    ("proc.oracle-engine.rss_mb", 214, "MiB", "oracle-engine.service", "rss"),
)

_prev_rx_bytes: int | None = None
_prev_rx_ts: float | None = None
_prev_proc_cpu: dict[str, tuple[int, int]] = {}


def _run(args: list[str], timeout: float = 5.0) -> str | None:
    try:
        proc = subprocess.run(
            args,
            capture_output=True,
            text=True,
            timeout=timeout,
            check=False,
        )
        if proc.returncode != 0:
            return None
        return proc.stdout.strip()
    except (OSError, subprocess.TimeoutExpired):
        return None


def _ping_ms(host: str) -> float | None:
    out = _run(["ping", "-c", "1", "-W", "2", host])
    if not out:
        return None
    match = re.search(r"time=(\d+(?:\.\d+)?)", out)
    if not match:
        return None
    return float(match.group(1))


def _wifi_rssi_dbm() -> float | None:
    out = _run(["iwconfig"])
    if not out:
        return None
    match = re.search(r"Signal level=(-?\d+)\s*dBm", out)
    if match:
        return float(match.group(1))
    return None


def _host_rx_kbps() -> float | None:
    global _prev_rx_bytes, _prev_rx_ts
    total = 0
    try:
        for line in Path("/proc/net/dev").read_text().splitlines()[2:]:
            parts = line.split()
            if len(parts) < 10:
                continue
            iface = parts[0].rstrip(":")
            if iface == "lo":
                continue
            total += int(parts[1])
    except OSError:
        return None

    now = datetime.now(timezone.utc).timestamp()
    if _prev_rx_bytes is None or _prev_rx_ts is None:
        _prev_rx_bytes = total
        _prev_rx_ts = now
        return 0.0

    elapsed = max(now - _prev_rx_ts, 0.001)
    kbps = (total - _prev_rx_bytes) / elapsed / 1024.0
    _prev_rx_bytes = total
    _prev_rx_ts = now
    return max(kbps, 0.0)


def _cpu_percent() -> float | None:
    try:
        lines = Path("/proc/stat").read_text().splitlines()
        cpu = next(l for l in lines if l.startswith("cpu "))
        parts = [int(x) for x in cpu.split()[1:]]
        idle = parts[3] + (parts[4] if len(parts) > 4 else 0)
        total = sum(parts)
        if not hasattr(_cpu_percent, "_last"):
            _cpu_percent._last = (idle, total)  # type: ignore[attr-defined]
            return None
        last_idle, last_total = _cpu_percent._last  # type: ignore[attr-defined]
        _cpu_percent._last = (idle, total)  # type: ignore[attr-defined]
        dt = total - last_total
        if dt <= 0:
            return None
        return 100.0 * (1.0 - (idle - last_idle) / dt)
    except (OSError, StopIteration, ValueError):
        return None


def _mem_percent() -> float | None:
    try:
        info: dict[str, int] = {}
        for line in Path("/proc/meminfo").read_text().splitlines():
            key, value = line.split(":", 1)
            info[key.strip()] = int(value.strip().split()[0])
        total = info.get("MemTotal")
        avail = info.get("MemAvailable")
        if not total or avail is None:
            return None
        return 100.0 * (1.0 - avail / total)
    except (OSError, ValueError):
        return None


def _disk_percent() -> float | None:
    try:
        usage = __import__("shutil").disk_usage("/")
        return 100.0 * usage.used / usage.total
    except OSError:
        return None


def _load_1m() -> float | None:
    try:
        return float(Path("/proc/loadavg").read_text().split()[0])
    except (OSError, ValueError, IndexError):
        return None


def _cpu_temp_c() -> float | None:
    for path in sorted(Path("/sys/class/thermal").glob("thermal_zone*/temp")):
        try:
            milli = int(path.read_text().strip())
            if milli > 0:
                return milli / 1000.0
        except (OSError, ValueError):
            continue
    return None


def _systemd_user_health(unit: str) -> float | None:
    out = _run(["systemctl", "--user", "is-active", unit])
    if out is None:
        return None
    return 1.0 if out.strip() == "active" else 0.0


def _docker_stats() -> dict[str, tuple[float, float]]:
    out = _run(["docker", "stats", "--no-stream", "--format", "{{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}"])
    stats: dict[str, tuple[float, float]] = {}
    if not out:
        return stats
    for line in out.splitlines():
        parts = line.split("\t")
        if len(parts) != 3:
            continue
        name, cpu_s, mem_s = parts
        cpu = float(cpu_s.rstrip("%") or 0)
        mem_mb = 0.0
        match = re.match(r"([\d.]+)\s*MiB", mem_s)
        if match:
            mem_mb = float(match.group(1))
        else:
            match = re.match(r"([\d.]+)\s*GiB", mem_s)
            if match:
                mem_mb = float(match.group(1)) * 1024.0
        stats[name] = (cpu, mem_mb)
    return stats


def _pid_for_unit(unit: str) -> int | None:
    out = _run(["systemctl", "--user", "show", unit, "-p", "MainPID", "--value"])
    if not out:
        return None
    try:
        pid = int(out.strip())
    except ValueError:
        return None
    return pid if pid > 0 else None


def _proc_usage(unit: str, kind: str) -> float | None:
    pid = _pid_for_unit(unit)
    if pid is None:
        return None
    stat_path = Path(f"/proc/{pid}/stat")
    try:
        stat = stat_path.read_text().split()
        utime = int(stat[13])
        stime = int(stat[14])
        rss_pages = int(stat[23])
    except (OSError, ValueError, IndexError):
        return None

    if kind == "rss":
        return rss_pages * 4096 / (1024 * 1024)

    total_jiffies = utime + stime
    now = datetime.now(timezone.utc).timestamp()
    key = f"{unit}:{kind}"
    prev = _prev_proc_cpu.get(key)
    _prev_proc_cpu[key] = (total_jiffies, now)
    if prev is None:
        return None
    prev_jiffies, prev_ts = prev
    elapsed = max(now - prev_ts, 0.001)
    hz = 100.0
    try:
        cpu_count = max(1, len(re.findall(r"^processor\s*:", Path("/proc/cpuinfo").read_text(), re.M)))
    except OSError:
        cpu_count = 1
    return max((total_jiffies - prev_jiffies) / hz / elapsed / cpu_count * 100.0, 0.0)


def _sample(
    ts: datetime,
    metric_id: str,
    slot: int,
    value: float,
    unit: str,
    source: str = "node3-host",
) -> MetricSample:
    return MetricSample(
        ts=ts,
        metric_id=metric_id,
        slot=slot,
        value=value,
        unit=unit,
        source=source,
        quality=1.0,
    )


def _append(
    samples: list[MetricSample],
    ts: datetime,
    metric_id: str,
    slot: int,
    unit: str,
    collector: Callable[[], float | None],
    source: str = "node3-host",
) -> None:
    value = collector()
    if value is None:
        return
    samples.append(_sample(ts, metric_id, slot, value, unit, source))


def build_samples(ts: datetime | None = None) -> list[MetricSample]:
    now = ts or datetime.now(timezone.utc)
    samples: list[MetricSample] = []

    _append(samples, now, "network.gateway.ping_ms", 10, "ms", lambda: _ping_ms(DEFAULT_GATEWAY))
    _append(samples, now, "network.wlan.rssi_dbm", 15, "dBm", _wifi_rssi_dbm)
    _append(samples, now, "network.host.rx_kbps", 20, "kbps", _host_rx_kbps)
    _append(samples, now, "network.internet.ping_ms", 25, "ms", lambda: _ping_ms(DEFAULT_INTERNET))

    _append(samples, now, "systems.node3.cpu_percent", 165, "%", _cpu_percent)
    _append(samples, now, "systems.node3.mem_percent", 168, "%", _mem_percent)
    _append(samples, now, "systems.node3.disk_percent", 171, "%", _disk_percent)
    _append(samples, now, "systems.node3.load_1m", 174, "load", _load_1m)
    _append(samples, now, "systems.node3.cpu_temp_c", 177, "C", _cpu_temp_c)
    _append(
        samples,
        now,
        "systems.habmon_nodered.health",
        180,
        "score",
        lambda: _systemd_user_health("habmon-nodered.service"),
    )
    _append(
        samples,
        now,
        "systems.oracle_engine.health",
        183,
        "score",
        lambda: _systemd_user_health("oracle-engine.service"),
    )

    docker = _docker_stats()
    container_slots = {
        "node3-adsb": (190, 193),
        "fpt-gateway": (196, 199),
    }
    for name, (cpu_slot, mem_slot) in container_slots.items():
        if name not in docker:
            continue
        cpu, mem_mb = docker[name]
        samples.append(
            _sample(now, f"container.{name}.cpu_percent", cpu_slot, cpu, "%", "node3-docker")
        )
        samples.append(
            _sample(now, f"container.{name}.mem_mb", mem_slot, mem_mb, "MiB", "node3-docker")
        )

    for metric_id, slot, unit, service, kind in PROC_UNITS:
        _append(
            samples,
            now,
            metric_id,
            slot,
            unit,
            lambda s=service, k=kind: _proc_usage(s, k),
            source="node3-proc",
        )

    return samples
