"""Map PM concentrations (µg/m³) to outward force using EPA 24h AQI-style tiers."""

from __future__ import annotations

from .force import clamp

# (concentration µg/m³, raw force 0–1 before slot weight)
PM2_5_TIERS: list[tuple[float, float]] = [
    (12.0, 0.0),  # good (matches registry reference)
    (35.4, 0.25),  # moderate
    (55.4, 0.45),  # unhealthy for sensitive groups
    (150.4, 0.70),  # unhealthy
    (250.4, 0.88),  # very unhealthy
    (500.0, 1.0),  # hazardous
]

PM10_TIERS: list[tuple[float, float]] = [
    (20.0, 0.0),  # good (project reference; EPA 24h good ≤54)
    (54.0, 0.25),
    (154.0, 0.45),
    (254.0, 0.70),
    (354.0, 0.88),
    (600.0, 1.0),
]

PM1_TIERS: list[tuple[float, float]] = [
    (10.0, 0.0),
    (25.0, 0.25),
    (40.0, 0.45),
    (100.0, 0.70),
    (175.0, 0.88),
    (350.0, 1.0),
]

PM_TIER_TABLES: dict[str, list[tuple[float, float]]] = {
    "pm2_5": PM2_5_TIERS,
    "pm10": PM10_TIERS,
    "pm1_0": PM1_TIERS,
}

PM_METRIC_IDS: dict[str, str] = {
    "habmon.air-01.pm2_5": "pm2_5",
    "habmon.air-01.pm10": "pm10",
    "habmon.air-01.pm1_0": "pm1_0",
}

PM_SLOT_KIND: dict[int, str] = {
    242: "pm2_5",
    246: "pm10",
    250: "pm1_0",
}

PM_SLOT_WEIGHT: dict[int, float] = {
    242: 0.8,
    246: 0.7,
    250: 0.65,
}


def pm_kind_from_metric_id(metric_id: str) -> str | None:
    return PM_METRIC_IDS.get(metric_id)


def pm_kind_from_slot(slot: int) -> str | None:
    return PM_SLOT_KIND.get(slot)


def pm_raw_force_from_value(value: float, pm_kind: str) -> float:
    tiers = PM_TIER_TABLES.get(pm_kind)
    if not tiers:
        return 0.0

    if value <= tiers[0][0]:
        return 0.0

    for (lo, force_lo), (hi, force_hi) in zip(tiers, tiers[1:]):
        if value <= hi:
            span = hi - lo
            if span <= 0:
                return force_hi
            t = (value - lo) / span
            return force_lo + t * (force_hi - force_lo)

    return tiers[-1][1]


def compute_pm_health_force(value: float, pm_kind: str, weight: float) -> float:
    raw = pm_raw_force_from_value(value, pm_kind)
    return clamp(raw * weight, 0.0, 1.0)
