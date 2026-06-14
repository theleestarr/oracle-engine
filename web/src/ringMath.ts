import type { OraclePoint, OracleState } from "./oracleTypes";
import { PM_SPIKE_SLOTS, pmHealthForce } from "./pmHealth";
import { formatMetricDisplay } from "./units";

export { PM_SPIKE_SLOTS } from "./pmHealth";

function angularDistanceDeg(a: number, b: number): number {
  const diff = Math.abs(a - b) % 360;
  return Math.min(diff, 360 - diff);
}

function raisedCosineFalloff(distance: number, width: number): number {
  if (distance >= width) return 0;
  return 0.5 * (1 + Math.cos((Math.PI * distance) / width));
}

export function radiusAtAngle(
  angleDeg: number,
  state: OracleState,
  baseRadius: number,
  t: number
): number {
  let r = baseRadius;

  r += Math.sin(((angleDeg * Math.PI) / 180) * 7 + t * 0.001) * 1.2;

  const { currentWidth, pressureWidth } = bumpWidthsForState(state);

  for (const p of state.points) {
    const d = angularDistanceDeg(angleDeg, p.angle_deg);

    const force = renderForceForPoint(p);

    const currentBump =
      force * FORCE_TO_RADIUS * raisedCosineFalloff(d, currentWidth);

    const pressureBump =
      p.pressure * PRESSURE_TO_RADIUS * raisedCosineFalloff(d, pressureWidth);

    r += currentBump + pressureBump;
  }

  return r;
}

export type SpikePinnacle = {
  angleDeg: number;
  radius: number;
  x: number;
  y: number;
};

export const DEFAULT_ALERT_THRESHOLD = 0.15;
/** Min % deviation from baseline before showing a spike label (most metrics). */
export const DEFAULT_LABEL_BASELINE_PCT = 0.1;
/** Min % deviation for system-layer labels (CPU, mem, disk, load, temp, etc.). */
export const SYSTEM_LABEL_BASELINE_PCT = 0.25;
/** @deprecated Use SYSTEM_LABEL_BASELINE_PCT */
export const SYSTEM_TEMP_LABEL_BASELINE_PCT = SYSTEM_LABEL_BASELINE_PCT;

const FORCE_TO_RADIUS = 24;
const PRESSURE_TO_RADIUS = 12;
/** Visual-only multiplier for PM slots (242/246/250) — does not affect alert force. */
const PM_SPIKE_LENGTH_MULTIPLIER = 2;

/** Degrees per registry slot — bumps must stay near this to avoid merged spikes. */
export function slotAngleDeg(state: OracleState): number {
  return 360 / (state.slot_count || 1024);
}

/** Angular bump half-widths scaled to slot density (360-ring used ~2.5° ≈ 2.5 slots). */
export function bumpWidthsForState(state: OracleState): {
  currentWidth: number;
  pressureWidth: number;
} {
  const slotDeg = slotAngleDeg(state);
  return {
    currentWidth: slotDeg * 0.55,
    pressureWidth: slotDeg * 1.5,
  };
}

/** Outward force used to draw the ring bump (health-scaled for PM). */
function renderForceForPoint(point: OraclePoint): number {
  if (
    PM_SPIKE_SLOTS.has(point.slot) &&
    point.value != null &&
    Number.isFinite(point.value)
  ) {
    return pmHealthForce(point.value, point.slot) * PM_SPIKE_LENGTH_MULTIPLIER;
  }
  return point.current_force;
}

function resolveHostLabel(point: OraclePoint, state?: OracleState): string {
  if (point.host_label) return point.host_label;
  const sector = state?.sectors?.find(
    (s) => s.host_id === point.host_id || s.id === point.sector_id
  );
  if (sector) return sector.label;
  return point.host_id ?? "unknown";
}

/** Show layer for docker/systemd/process metrics so container vs host is obvious. */
function layerTag(point: OraclePoint): string | null {
  const layer = point.layer;
  if (layer === "container" || layer === "service" || layer === "process") {
    return layer;
  }
  if (point.metric_id?.includes(".container.")) return "container";
  if (point.metric_id?.includes(".service.")) return "service";
  if (point.metric_id?.includes(".process.")) return "process";
  return null;
}

/** Alert label: host · [layer ·] metric [value unit]. */
export function formatSpikeLabelText(
  point: OraclePoint,
  state?: OracleState
): string {
  const host = resolveHostLabel(point, state).toUpperCase();
  const layer = layerTag(point);
  const metric = point.label.toUpperCase();
  const head = layer ? `${host} · ${layer} · ${metric}` : `${host} · ${metric}`;

  if (point.value == null || !Number.isFinite(point.value)) {
    return head;
  }
  return `${head} ${formatMetricDisplay(point.value, point.unit, point.metric_id)}`;
}

/** One label per angular cluster — keeps stacked labels off a single merged spike. */
export function clusterAlertingPoints(
  points: OraclePoint[],
  state: OracleState
): OraclePoint[] {
  const slotDeg = slotAngleDeg(state);
  const clusterSpan = slotDeg * 0.65;
  const sorted = [...points].sort((a, b) => a.angle_deg - b.angle_deg);
  const clusters: OraclePoint[][] = [];

  for (const point of sorted) {
    const last = clusters[clusters.length - 1];
    if (
      last &&
      angularDistanceDeg(point.angle_deg, last[last.length - 1].angle_deg) <
        clusterSpan
    ) {
      last.push(point);
    } else {
      clusters.push([point]);
    }
  }

  return clusters.map((group) =>
    group.reduce((best, point) => {
      const bestSev = Math.max(
        Math.abs(best.current_force),
        best.pressure
      );
      const pointSev = Math.max(
        Math.abs(point.current_force),
        point.pressure
      );
      return pointSev > bestSev ? point : best;
    })
  );
}

/** Percent deviation of value from baseline (0.1 = 10%). */
export function percentOffBaseline(value: number, baseline: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(baseline)) return 0;
  const denom = Math.abs(baseline);
  if (denom < 1e-9) {
    return Math.abs(value) > 1e-9 ? 1 : 0;
  }
  return Math.abs(value - baseline) / denom;
}

/** PM health spikes always label when alerting — EPA tiers, not % baseline. */
function usesBaselineLabelGate(point: OraclePoint): boolean {
  if (PM_SPIKE_SLOTS.has(point.slot)) return false;
  if (point.layer === "service") return false;
  return true;
}

function labelBaselinePctForPoint(
  point: OraclePoint,
  defaultPct = DEFAULT_LABEL_BASELINE_PCT
): number {
  if (point.layer === "system") {
    return SYSTEM_LABEL_BASELINE_PCT;
  }
  return defaultPct;
}

/** True when force or pressure severity meets the alerting threshold. */
export function isAlertingPoint(
  point: OraclePoint,
  threshold = DEFAULT_ALERT_THRESHOLD
): boolean {
  return Math.max(Math.abs(point.current_force), point.pressure) >= threshold;
}

/** Label when live force is alerting and value is enough off baseline (10% most, 25% system). */
export function shouldShowSpikeLabel(
  point: OraclePoint,
  alertThreshold = DEFAULT_ALERT_THRESHOLD,
  baselineLabelPct = DEFAULT_LABEL_BASELINE_PCT
): boolean {
  if (Math.abs(point.current_force) < alertThreshold) {
    return false;
  }
  if (!usesBaselineLabelGate(point)) {
    return true;
  }
  if (
    point.value == null ||
    point.baseline == null ||
    !Number.isFinite(point.value) ||
    !Number.isFinite(point.baseline)
  ) {
    return true;
  }
  const pct = labelBaselinePctForPoint(point, baselineLabelPct);
  return percentOffBaseline(point.value, point.baseline) >= pct;
}

/** Anchor on the drawn ring at this slot's assigned angle. */
export function spikeAnchorForPoint(
  point: OraclePoint,
  state: OracleState,
  baseRadius: number,
  t: number,
  cx: number,
  cy: number
): SpikePinnacle {
  const ringRadius = radiusAtAngle(point.angle_deg, state, baseRadius, t);
  const rad = ((point.angle_deg - 90) * Math.PI) / 180;

  return {
    angleDeg: point.angle_deg,
    radius: ringRadius,
    x: cx + Math.cos(rad) * ringRadius,
    y: cy + Math.sin(rad) * ringRadius,
  };
}

/** Find the radial extremum of a spike and label anchor just beyond it. */
export function spikePinnacle(
  point: OraclePoint,
  state: OracleState,
  baseRadius: number,
  t: number,
  cx: number,
  cy: number,
  labelOffset = 14
): SpikePinnacle {
  const anchor = spikeAnchorForPoint(point, state, baseRadius, t, cx, cy);
  const outward = point.direction !== "inward";
  const rad = ((anchor.angleDeg - 90) * Math.PI) / 180;
  const labelRadius =
    anchor.radius + (outward ? labelOffset : -labelOffset);

  return {
    ...anchor,
    x: cx + Math.cos(rad) * labelRadius,
    y: cy + Math.sin(rad) * labelRadius,
  };
}
