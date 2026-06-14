import type { OracleHeartbeat, OracleState, OracleWindow } from "./oracleTypes";

export async function fetchOracleState(
  window: OracleWindow = "realtime"
): Promise<OracleState> {
  const resp = await fetch(`/oracle/state?window=${window}`);
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  return resp.json();
}

export async function fetchOracleHeartbeat(): Promise<OracleHeartbeat> {
  const resp = await fetch("/oracle/heartbeat");
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  return resp.json();
}
