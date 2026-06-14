/** EPA 24h-style PM tiers — keep in sync with backend/oracle_engine/pm_health.py */

export type PmKind = "pm2_5" | "pm10" | "pm1_0";

const PM2_5_TIERS: ReadonlyArray<readonly [number, number]> = [
  [12.0, 0.0],
  [35.4, 0.25],
  [55.4, 0.45],
  [150.4, 0.7],
  [250.4, 0.88],
  [500.0, 1.0],
];

const PM10_TIERS: ReadonlyArray<readonly [number, number]> = [
  [20.0, 0.0],
  [54.0, 0.25],
  [154.0, 0.45],
  [254.0, 0.7],
  [354.0, 0.88],
  [600.0, 1.0],
];

const PM1_TIERS: ReadonlyArray<readonly [number, number]> = [
  [10.0, 0.0],
  [25.0, 0.25],
  [40.0, 0.45],
  [100.0, 0.7],
  [175.0, 0.88],
  [350.0, 1.0],
];

const PM_TIER_TABLES: Record<PmKind, ReadonlyArray<readonly [number, number]>> = {
  pm2_5: PM2_5_TIERS,
  pm10: PM10_TIERS,
  pm1_0: PM1_TIERS,
};

const PM_METRIC_SUFFIXES: ReadonlyArray<readonly [string, PmKind]> = [
  [".pm2_5", "pm2_5"],
  [".pm10", "pm10"],
  [".pm1_0", "pm1_0"],
];

export function pmKindFromMetricId(metricId?: string | null): PmKind | null {
  if (!metricId) return null;
  for (const [suffix, kind] of PM_METRIC_SUFFIXES) {
    if (metricId.endsWith(suffix)) return kind;
  }
  return null;
}

export function isPmMetric(metricId?: string | null): boolean {
  return pmKindFromMetricId(metricId) != null;
}

export function pmRawForceFromValue(value: number, kind: PmKind): number {
  const tiers = PM_TIER_TABLES[kind];
  if (value <= tiers[0][0]) {
    return 0;
  }

  for (let i = 0; i < tiers.length - 1; i++) {
    const [lo, forceLo] = tiers[i];
    const [hi, forceHi] = tiers[i + 1];
    if (value <= hi) {
      const span = hi - lo;
      if (span <= 0) {
        return forceHi;
      }
      const t = (value - lo) / span;
      return forceLo + t * (forceHi - forceLo);
    }
  }

  return tiers[tiers.length - 1][1];
}

export function pmHealthForce(
  value: number,
  metricId?: string | null,
  weight = 1
): number {
  const kind = pmKindFromMetricId(metricId);
  if (!kind) {
    return 0;
  }
  const raw = pmRawForceFromValue(value, kind);
  return Math.max(0, Math.min(1, raw * weight));
}
