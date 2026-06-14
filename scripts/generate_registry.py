#!/usr/bin/env python3
"""Generate slot_registry.json from deploy/registry.template.json."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent
DEFAULT_TEMPLATE = REPO_ROOT / "deploy" / "registry.template.json"
DEFAULT_OUTPUT = REPO_ROOT / "data" / "slot_registry.json"


def angle_for_slot(slot: int, slot_count: int) -> float:
    return round(slot * 360.0 / slot_count, 4)


def binding(
    slot: int,
    slot_count: int,
    metric_id: str,
    label: str,
    unit: str,
    policy: str,
    weight: float,
    host_id: str,
    sector_id: str,
    layer: str,
    reference: float | None = None,
) -> dict:
    entry = {
        "slot": slot,
        "angle_deg": angle_for_slot(slot, slot_count),
        "state": "assigned",
        "metric_id": metric_id,
        "guid": f"mon_{metric_id.replace('.', '_').replace('-', '_')}",
        "label": label,
        "unit": unit,
        "direction_policy": policy,
        "weight": weight,
        "baseline_mode": "rolling",
        "host_id": host_id,
        "sector_id": sector_id,
        "layer": layer,
    }
    if reference is not None:
        entry["reference_value"] = reference
    return entry


def sector_entry(
    spec: dict,
    slot_count: int,
    sector_size: int,
) -> dict:
    start = int(spec["slot_start"])
    end = start + sector_size - 1
    return {
        "id": spec["id"],
        "host_id": spec["host_id"],
        "label": spec["label"],
        "slot_start": start,
        "slot_end": end,
        "angle_start_deg": angle_for_slot(start, slot_count),
        "angle_end_deg": angle_for_slot(end, slot_count),
        "enabled": spec.get("enabled", True),
        "role": spec.get("role", "host"),
    }


def generate(hosts_doc: dict) -> dict:
    slot_count = int(hosts_doc.get("slot_count", 1024))
    sector_size = int(hosts_doc.get("sector_size", 170))
    sectors_spec = hosts_doc.get("sectors", [])

    sectors = [sector_entry(spec, slot_count, sector_size) for spec in sectors_spec]
    slots: list[dict] = []

    for spec in sectors_spec:
        if not spec.get("enabled", True):
            continue
        base = int(spec["slot_start"])
        host_id = spec["host_id"]
        sector_id = spec["id"]
        for metric in spec.get("metrics", []):
            slots.append(
                binding(
                    base + int(metric["offset"]),
                    slot_count,
                    metric["metric_id"],
                    metric["label"],
                    metric["unit"],
                    metric.get("policy", "signed"),
                    float(metric.get("weight", 1.0)),
                    host_id,
                    sector_id,
                    metric.get("layer", "metric"),
                    metric.get("reference"),
                )
            )

    slots.sort(key=lambda item: item["slot"])
    return {
        "schema_version": 1,
        "slot_count": slot_count,
        "render_profile": hosts_doc.get("render_profile", "web_1024"),
        "render_vectors": hosts_doc.get("render_vectors", 4096),
        "sector_size": sector_size,
        "sectors": sectors,
        "slots": slots,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--template",
        type=Path,
        default=DEFAULT_TEMPLATE,
        help="Sector + metric layout JSON (default: deploy/registry.template.json)",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=DEFAULT_OUTPUT,
        help="Output slot_registry.json path",
    )
    args = parser.parse_args()

    hosts_doc = json.loads(args.template.read_text())
    registry = generate(hosts_doc)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(registry, indent=2) + "\n")
    assigned = sum(1 for slot in registry["slots"] if slot.get("metric_id"))
    print(f"Wrote {args.output} ({assigned} assigned slots, {len(registry['sectors'])} sectors)")


if __name__ == "__main__":
    main()
