import type { OraclePoint, OracleState } from "./oracleTypes";
import {
  DEFAULT_ALERT_THRESHOLD,
  isAlertingPoint,
  percentOffBaseline,
  shouldShowSpikeLabel,
} from "./ringMath";

export type SpikeSortKey =
  | "slot"
  | "angle"
  | "host"
  | "layer"
  | "container"
  | "label"
  | "value"
  | "baseline"
  | "delta_pct"
  | "severity"
  | "direction";

export type SortDirection = "asc" | "desc";

export type SpikeSort = {
  key: SpikeSortKey;
  direction: SortDirection;
};

export type SpikeFilters = {
  host: string;
  layer: string;
  container: string;
  sort: SpikeSort;
  labeledOnly: boolean;
  alertingOnly: boolean;
};

export const DEFAULT_SPIKE_SORT: SpikeSort = {
  key: "severity",
  direction: "desc",
};

export const DEFAULT_SPIKE_FILTERS: SpikeFilters = {
  host: "all",
  layer: "all",
  container: "all",
  sort: DEFAULT_SPIKE_SORT,
  labeledOnly: false,
  alertingOnly: true,
};

export const SPIKE_SORT_COLUMNS: Array<{ key: SpikeSortKey; label: string }> = [
  { key: "slot", label: "Slot" },
  { key: "angle", label: "Angle" },
  { key: "host", label: "Host" },
  { key: "layer", label: "Layer" },
  { key: "container", label: "Container" },
  { key: "label", label: "Metric" },
  { key: "value", label: "Value" },
  { key: "baseline", label: "Baseline" },
  { key: "delta_pct", label: "Δ%" },
  { key: "severity", label: "Severity" },
  { key: "direction", label: "Dir" },
];

export const DEFAULT_SPIKE_COLUMN_ORDER: SpikeSortKey[] =
  SPIKE_SORT_COLUMNS.map((col) => col.key);

const SPIKE_COLUMN_LABELS = new Map(
  SPIKE_SORT_COLUMNS.map((col) => [col.key, col.label])
);

export function spikeColumnLabel(key: SpikeSortKey): string {
  return SPIKE_COLUMN_LABELS.get(key) ?? key;
}

export function normalizeColumnOrder(
  order: SpikeSortKey[] | null | undefined
): SpikeSortKey[] {
  const valid = new Set(DEFAULT_SPIKE_COLUMN_ORDER);
  const seen = new Set<SpikeSortKey>();
  const normalized: SpikeSortKey[] = [];
  for (const key of order ?? []) {
    if (valid.has(key) && !seen.has(key)) {
      normalized.push(key);
      seen.add(key);
    }
  }
  for (const key of DEFAULT_SPIKE_COLUMN_ORDER) {
    if (!seen.has(key)) normalized.push(key);
  }
  return normalized;
}

export function reorderColumn(
  order: SpikeSortKey[],
  fromKey: SpikeSortKey,
  toKey: SpikeSortKey
): SpikeSortKey[] {
  const from = order.indexOf(fromKey);
  const to = order.indexOf(toKey);
  if (from < 0 || to < 0 || from === to) return order;
  const next = [...order];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export function containerFromMetric(metricId?: string | null): string | null {
  if (!metricId) return null;
  const match = metricId.match(/\.container\.([^.]+)\./);
  return match?.[1] ?? null;
}

export function severityOf(point: OraclePoint): number {
  return Math.max(Math.abs(point.current_force), point.pressure);
}

export function deltaPctOf(point: OraclePoint): number | null {
  if (
    point.value == null ||
    point.baseline == null ||
    !Number.isFinite(point.value) ||
    !Number.isFinite(point.baseline)
  ) {
    return null;
  }
  return percentOffBaseline(point.value, point.baseline) * 100;
}

export function uniqueContainers(points: OraclePoint[]): string[] {
  const names = new Set<string>();
  for (const point of points) {
    const name = containerFromMetric(point.metric_id);
    if (name) names.add(name);
  }
  return [...names].sort();
}

export function uniqueLayers(points: OraclePoint[]): string[] {
  const layers = new Set<string>();
  for (const point of points) {
    if (point.layer) layers.add(point.layer);
  }
  return [...layers].sort();
}

function compareText(a: string, b: string): number {
  return a.localeCompare(b, undefined, { sensitivity: "base" });
}

function compareOptionalNumber(
  a: number | null | undefined,
  b: number | null | undefined
): number {
  const aOk = a != null && Number.isFinite(a);
  const bOk = b != null && Number.isFinite(b);
  if (!aOk && !bOk) return 0;
  if (!aOk) return 1;
  if (!bOk) return -1;
  return a - b;
}

export function compareSpikeRows(
  a: OraclePoint,
  b: OraclePoint,
  key: SpikeSortKey
): number {
  switch (key) {
    case "slot":
      return a.slot - b.slot;
    case "angle":
      return a.angle_deg - b.angle_deg;
    case "host":
      return compareText(
        a.host_label ?? a.host_id ?? "",
        b.host_label ?? b.host_id ?? ""
      );
    case "layer":
      return compareText(a.layer ?? "", b.layer ?? "");
    case "container":
      return compareText(
        containerFromMetric(a.metric_id) ?? "",
        containerFromMetric(b.metric_id) ?? ""
      );
    case "label":
      return compareText(a.label, b.label);
    case "value":
      return compareOptionalNumber(a.value, b.value);
    case "baseline":
      return compareOptionalNumber(a.baseline, b.baseline);
    case "delta_pct":
      return compareOptionalNumber(deltaPctOf(a), deltaPctOf(b));
    case "direction":
      return compareText(a.direction, b.direction);
    case "severity":
      return severityOf(a) - severityOf(b);
    default:
      return 0;
  }
}

export function filterSpikes(
  state: OracleState,
  filters: SpikeFilters
): OraclePoint[] {
  const threshold = state.alert_threshold ?? DEFAULT_ALERT_THRESHOLD;
  let rows = [...state.points];

  if (filters.alertingOnly) {
    rows = rows.filter((p) => isAlertingPoint(p, threshold));
  }
  if (filters.labeledOnly) {
    rows = rows.filter((p) => shouldShowSpikeLabel(p, threshold));
  }
  if (filters.host !== "all") {
    rows = rows.filter((p) => p.host_id === filters.host);
  }
  if (filters.layer !== "all") {
    rows = rows.filter((p) => p.layer === filters.layer);
  }
  if (filters.container !== "all") {
    rows = rows.filter(
      (p) => containerFromMetric(p.metric_id) === filters.container
    );
  }

  return sortSpikes(rows, filters.sort);
}

export function sortSpikes(
  points: OraclePoint[],
  sort: SpikeSort
): OraclePoint[] {
  const mult = sort.direction === "asc" ? 1 : -1;
  return [...points].sort(
    (a, b) => compareSpikeRows(a, b, sort.key) * mult
  );
}

export function toggleSort(
  current: SpikeSort,
  key: SpikeSortKey
): SpikeSort {
  if (current.key === key) {
    return {
      key,
      direction: current.direction === "asc" ? "desc" : "asc",
    };
  }
  const descByDefault: SpikeSortKey[] = [
    "severity",
    "delta_pct",
    "value",
    "baseline",
    "angle",
    "slot",
  ];
  return {
    key,
    direction: descByDefault.includes(key) ? "desc" : "asc",
  };
}

export function formatValue(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  if (Number.isInteger(value) || Math.abs(value) >= 100) {
    return String(Math.round(value));
  }
  if (Math.abs(value) >= 10) return value.toFixed(1);
  return value.toFixed(2);
}
