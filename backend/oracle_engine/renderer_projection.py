"""Project slot forces onto render-vector radii for validation and export."""

import math
from .models import OracleState
from .pm_health import compute_pm_health_force, pm_kind_from_slot, PM_SLOT_WEIGHT


def angular_distance_deg(a: float, b: float) -> float:
    diff = abs(a - b) % 360
    return min(diff, 360 - diff)


def raised_cosine_falloff(distance: float, width: float) -> float:
    if distance >= width:
        return 0.0
    return 0.5 * (1.0 + math.cos(math.pi * distance / width))


FORCE_TO_RADIUS = 24.0
PRESSURE_TO_RADIUS = 12.0
# Visual-only multiplier for PM slots (242/246/250) — does not affect alert force.
PM_SPIKE_LENGTH_MULTIPLIER = 2.0


def render_force_for_point(point) -> float:
    pm_kind = pm_kind_from_slot(point.slot)
    if pm_kind and point.value is not None:
        weight = PM_SLOT_WEIGHT.get(point.slot, 1.0)
        return compute_pm_health_force(point.value, pm_kind, weight) * PM_SPIKE_LENGTH_MULTIPLIER
    return point.current_force


def radius_at_angle(
    angle_deg: float,
    state: OracleState,
    base_radius: float,
    time_s: float = 0.0,
) -> float:
    r = base_radius
    r += math.sin((angle_deg * math.pi / 180) * 7 + time_s * 0.8) * 1.2

    for point in state.points:
        d = angular_distance_deg(angle_deg, point.angle_deg)
        force = render_force_for_point(point)
        current_bump = force * FORCE_TO_RADIUS * raised_cosine_falloff(d, 2.5)
        pressure_bump = point.pressure * PRESSURE_TO_RADIUS * raised_cosine_falloff(d, 6.0)
        r += current_bump + pressure_bump

    return r


def project_ring_points(
    state: OracleState,
    base_radius: float,
    time_s: float = 0.0,
) -> list[tuple[float, float]]:
    """Return (x, y) coordinates for each render vector on a unit-normalized ring."""
    render_vectors = state.render_vectors
    points: list[tuple[float, float]] = []

    for i in range(render_vectors + 1):
        angle_deg = (i / render_vectors) * 360
        rad = math.radians(angle_deg - 90)
        r = radius_at_angle(angle_deg, state, base_radius, time_s)
        points.append((math.cos(rad) * r, math.sin(rad) * r))

    return points
