import type { OraclePoint, OracleState } from "./oracleTypes";
import {
  clusterAlertingPoints,
  formatSpikeLabelText,
  shouldShowSpikeLabel,
} from "./ringMath";

export type DivergenceCluster = {
  point: OraclePoint;
  angleDeg: number;
  label: string;
  severity: number;
};

export function listDivergenceClusters(state: OracleState): DivergenceCluster[] {
  const threshold = state.alert_threshold ?? 0.15;
  const alerting = state.points.filter((point) =>
    shouldShowSpikeLabel(point, threshold)
  );
  return clusterAlertingPoints(alerting, state)
    .map((point) => ({
      point,
      angleDeg: point.angle_deg,
      label: formatSpikeLabelText(point, state),
      severity: Math.max(Math.abs(point.current_force), point.pressure),
    }))
    .sort((a, b) => b.severity - a.severity);
}
