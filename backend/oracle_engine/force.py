import math
from .models import DirectionPolicy


def clamp(value: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, value))


def curve_signed_z(z: float, z_cap: float = 5.0, exponent: float = 1.35) -> float:
    """
    Convert z-score to -1..1 force.
    Small deviations barely move; large deviations become visible.
    """
    if z == 0:
        return 0.0

    sign = 1.0 if z > 0 else -1.0
    magnitude = min(abs(z), z_cap) / z_cap
    curved = math.pow(magnitude, exponent)
    return sign * curved


def apply_direction_policy(raw_force: float, policy: DirectionPolicy) -> float:
    if policy == "signed":
        return raw_force

    if policy == "higher_is_bad":
        return raw_force if raw_force >= 0 else raw_force * 0.25

    if policy == "lower_is_bad":
        if raw_force < 0:
            return abs(raw_force)
        return raw_force * -0.15

    if policy == "binary":
        return max(0.0, raw_force)

    if policy == "stale":
        return -0.5

    return raw_force


def compute_force(
    current: float,
    baseline: float,
    stddev: float,
    weight: float,
    policy: DirectionPolicy,
) -> float:
    safe_stddev = max(stddev, 0.000001)
    z = (current - baseline) / safe_stddev
    raw = curve_signed_z(z)
    directed = apply_direction_policy(raw, policy)
    weighted = directed * weight
    return clamp(weighted, -1.0, 1.0)
