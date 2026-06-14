import type { HeartbeatEntry, HeartbeatStatus, OracleHeartbeat } from "./oracleTypes";
import { formatMetricDisplay } from "./units";

export type HeartbeatSortKey =
  | "status"
  | "last_ts"
  | "slot"
  | "monitor_line"
  | "value"
  | "age_seconds"
  | "source";

export type HeartbeatSort = {
  key: HeartbeatSortKey;
  direction: "asc" | "desc";
};

export const DEFAULT_HEARTBEAT_SORT: HeartbeatSort = {
  key: "slot",
  direction: "asc",
};

const STATUS_ORDER: Record<HeartbeatStatus, number> = {
  missing: 0,
  stale: 1,
  fresh: 2,
};

export function formatHeartbeatTimestamp(ts?: string | null): string {
  if (!ts) return "—";
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return ts;
  return date.toISOString().replace("T", " ").replace(/\.\d{3}Z$/, "Z");
}

export function formatHeartbeatAge(ageSeconds?: number | null): string {
  if (ageSeconds == null || !Number.isFinite(ageSeconds)) return "—";
  const age = Math.max(0, Math.round(ageSeconds));
  if (age < 60) return `${age}s`;
  if (age < 3600) return `${Math.floor(age / 60)}m ${age % 60}s`;
  return `${Math.floor(age / 3600)}h ${Math.floor((age % 3600) / 60)}m`;
}

export function formatHeartbeatValue(entry: HeartbeatEntry): string {
  return formatMetricDisplay(entry.value, entry.unit, entry.metric_id);
}

export function statusLabel(status: HeartbeatStatus): string {
  if (status === "fresh") return "FRESH";
  if (status === "stale") return "STALE";
  return "MISSING";
}

export function filterHeartbeatEntries(
  heartbeat: OracleHeartbeat,
  host: string
): HeartbeatEntry[] {
  let rows = [...heartbeat.entries];
  if (host !== "all") {
    rows = rows.filter((entry) => entry.host_id === host);
  }
  return rows;
}

function compareText(a: string, b: string): number {
  return a.localeCompare(b, undefined, { sensitivity: "base" });
}

export function compareHeartbeatRows(
  a: HeartbeatEntry,
  b: HeartbeatEntry,
  key: HeartbeatSortKey
): number {
  switch (key) {
    case "status":
      return STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
    case "last_ts":
      return compareText(a.last_ts ?? "", b.last_ts ?? "");
    case "slot":
      return a.slot - b.slot;
    case "monitor_line":
      return compareText(a.monitor_line, b.monitor_line);
    case "value":
      if (a.value == null && b.value == null) return 0;
      if (a.value == null) return 1;
      if (b.value == null) return -1;
      return a.value - b.value;
    case "age_seconds":
      if (a.age_seconds == null && b.age_seconds == null) return 0;
      if (a.age_seconds == null) return 1;
      if (b.age_seconds == null) return -1;
      return a.age_seconds - b.age_seconds;
    case "source":
      return compareText(a.source ?? "", b.source ?? "");
    default:
      return 0;
  }
}

export function sortHeartbeatEntries(
  entries: HeartbeatEntry[],
  sort: HeartbeatSort
): HeartbeatEntry[] {
  const mult = sort.direction === "asc" ? 1 : -1;
  return [...entries].sort(
    (a, b) => compareHeartbeatRows(a, b, sort.key) * mult
  );
}

export function toggleHeartbeatSort(
  current: HeartbeatSort,
  key: HeartbeatSortKey
): HeartbeatSort {
  if (current.key === key) {
    return {
      key,
      direction: current.direction === "asc" ? "desc" : "asc",
    };
  }
  const descByDefault: HeartbeatSortKey[] = [
    "last_ts",
    "value",
    "age_seconds",
    "slot",
  ];
  return {
    key,
    direction: descByDefault.includes(key) ? "desc" : "asc",
  };
}

export function heartbeatSummary(entries: HeartbeatEntry[]): string {
  const fresh = entries.filter((entry) => entry.status === "fresh").length;
  const stale = entries.filter((entry) => entry.status === "stale").length;
  const missing = entries.filter((entry) => entry.status === "missing").length;
  return `${entries.length} assigned · ${fresh} fresh · ${stale} stale · ${missing} missing`;
}
