import type { OraclePoint, OracleState } from "./oracleTypes";
import { formatMetricDisplay } from "./units";

/** Hub slots for oracle-stack.target + its member services/processes. */
export const ORACLE_STACK_SLOT_ORDER = [22, 20, 21, 50, 51, 52, 53] as const;

export type StackRow = {
  point: OraclePoint;
  status: "up" | "down" | "unknown";
  detail: string;
};

function stackStatus(point: OraclePoint): StackRow["status"] {
  if (point.value == null || !Number.isFinite(point.value)) return "unknown";
  if (point.layer === "service" || point.layer === "meta") {
    return point.value >= 0.5 ? "up" : "down";
  }
  return "up";
}

function stackDetail(point: OraclePoint): string {
  if (point.value == null || !Number.isFinite(point.value)) return "no sample";
  if (point.layer === "service" || point.layer === "meta") {
    return point.value >= 0.5 ? "active" : "inactive";
  }
  return formatMetricDisplay(point.value, point.unit, point.metric_id);
}

export function listOracleStackRows(state: OracleState): StackRow[] {
  const bySlot = new Map(state.points.map((point) => [point.slot, point]));
  const rows: StackRow[] = [];
  for (const slot of ORACLE_STACK_SLOT_ORDER) {
    const point = bySlot.get(slot);
    if (!point) continue;
    rows.push({
      point,
      status: stackStatus(point),
      detail: stackDetail(point),
    });
  }
  return rows;
}
