import { formatValue } from "./spikeList";

export function isTemperatureMetric(
  unit?: string | null,
  metricId?: string | null
): boolean {
  const normalizedUnit = (unit ?? "").trim().toLowerCase().replace("°", "");
  if (normalizedUnit === "c" || normalizedUnit === "celsius") {
    return true;
  }

  const id = (metricId ?? "").toLowerCase();
  return (
    id.includes("temperature") ||
    id.includes("cpu_temp") ||
    id.endsWith("_temp_c")
  );
}

export function celsiusToFahrenheit(celsius: number): number {
  return (celsius * 9) / 5 + 32;
}

export function formatMetricDisplay(
  value: number | null | undefined,
  unit?: string | null,
  metricId?: string | null
): string {
  if (value == null || !Number.isFinite(value)) return "—";

  if (isTemperatureMetric(unit, metricId)) {
    const fahrenheit = celsiusToFahrenheit(value);
    return `${formatValue(value)}°C / ${formatValue(fahrenheit)}°F`;
  }

  const suffix = unit ? ` ${unit}` : "";
  return `${formatValue(value)}${suffix}`;
}
