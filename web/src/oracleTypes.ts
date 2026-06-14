export type OracleWindow = "realtime" | "1h" | "24h" | "7d" | "30d";

export type RingSector = {
  id: string;
  host_id: string;
  label: string;
  slot_start: number;
  slot_end: number;
  angle_start_deg: number;
  angle_end_deg: number;
  enabled: boolean;
  role: string;
};

export type OraclePoint = {
  slot: number;
  angle_deg: number;
  label: string;
  current_force: number;
  pressure: number;
  confidence: number;
  direction: "outward" | "inward" | "flat";
  value?: number | null;
  unit?: string | null;
  baseline?: number | null;
  metric_id?: string | null;
  host_id?: string | null;
  host_label?: string | null;
  sector_id?: string | null;
  layer?: string | null;
};

export type OracleState = {
  schema_version?: number;
  profile?: string;
  slot_count: number;
  render_vectors: number;
  sector_size?: number;
  window: OracleWindow;
  headline: string;
  stability: number | null;
  confidence: number;
  cycle_seconds?: number;
  alert_threshold?: number;
  updated_at?: string;
  sectors?: RingSector[];
  points: OraclePoint[];
};

export type HeartbeatStatus = "fresh" | "stale" | "missing";

export type HeartbeatEntry = {
  slot: number;
  angle_deg: number;
  metric_id: string;
  label: string;
  host_id?: string | null;
  host_label?: string | null;
  sector_id?: string | null;
  layer?: string | null;
  unit?: string | null;
  monitor_type: string;
  monitor_line: string;
  last_ts?: string | null;
  age_seconds?: number | null;
  value?: number | null;
  source?: string | null;
  quality?: number | null;
  confidence: number;
  status: HeartbeatStatus;
};

export type OracleHeartbeat = {
  updated_at: string;
  stale_after_seconds: number;
  entries: HeartbeatEntry[];
};
