# Oracle Engine

Generic **metric ingest + radial web UI**. Assign any metric to any slot via a JSON registry; collectors POST samples over HTTP. No bundled sensor stacks, firmware, or host agents.

https://github.com/theleestarr/oracle-engine

## Model

```
Your collectors / pipelines
        │  POST /metrics/batch
        ▼
  Oracle engine (FastAPI)
  registry · baselines · force · persistence
        │
        ▼
  Web UI — ring renderer + spikes / heartbeat
```

**Core rule:** slots are fixed addresses. You define the map in `data/slot_registry.json`. The engine only accepts samples whose `metric_id` and `slot` match that registry.

## What's included

| Piece | Role |
|-------|------|
| `backend/oracle_engine/` | Ingest API, baselines, force model, state persistence |
| `web/` | 1024-slot ring UI and spikes page |
| `data/slot_registry.json` | Your metric → slot bindings |
| `contracts/` | JSON schemas for registry, samples, and state |

## Quick start

```bash
git clone https://github.com/theleestarr/oracle-engine.git
cd oracle-engine
cp .env.example .env
python3 scripts/generate_registry.py   # or edit data/slot_registry.json directly
docker-compose up -d --build
```

Open `http://<host>:8088/`.

## Slot registry

Edit `deploy/registry.template.json` (sectors + metrics), then regenerate:

```bash
python3 scripts/generate_registry.py \
  --template deploy/registry.template.json \
  --output data/slot_registry.json
curl -X POST http://127.0.0.1:8088/admin/reload-registry
```

Or edit `data/slot_registry.json` directly — schema: `contracts/slot_registry.schema.json`.

Each assigned slot needs at minimum:

- `slot`, `angle_deg`, `state: "assigned"`, `metric_id`, `label`, `unit`
- `direction_policy`: `signed` | `higher_is_bad` | `lower_is_bad` | `binary` | `stale`
- optional: `host_id`, `sector_id`, `layer`, `reference_value`, `weight` (0–1)

Metric IDs are opaque strings — use whatever naming fits your infrastructure (`app.db.latency_ms`, `site_a.power_kw`, etc.).

## Ingesting metrics

```bash
curl -sS -X POST http://127.0.0.1:8088/metrics/batch \
  -H 'Content-Type: application/json' \
  -d '{
    "samples": [
      {
        "ts": "2026-06-14T12:00:00Z",
        "metric_id": "primary.system.cpu_percent",
        "slot": 0,
        "value": 42.5,
        "unit": "%",
        "source": "my-collector",
        "quality": 1.0
      }
    ]
  }'
```

Single sample: `POST /metrics/sample`. Schema: `contracts/metric_sample.schema.json`.

## HTTP surface

| Path | Description |
|------|-------------|
| `GET /` | Ring UI |
| `GET /spikes` | Spikes + heartbeat panel |
| `GET /health` | Liveness |
| `GET /oracle/state?window=realtime` | Ring state JSON |
| `GET /oracle/heartbeat` | Per-slot freshness |
| `POST /metrics/batch` | Ingest metrics |
| `POST /admin/reload-registry` | Reload registry without restart |

## Configuration

| Variable | Default | Notes |
|----------|---------|-------|
| `ORACLE_REGISTRY_PATH` | `/data/slot_registry.json` | Mount `./data` in Docker |
| `ORACLE_STATE_PATH` | `/data/oracle_state.json` | Baselines + history |
| `ORACLE_ALERT_THRESHOLD` | `0.15` | Divergence headline threshold |
| `ORACLE_BASELINE_MAX_SAMPLES` | `2880` | Rolling baseline window |

## PM metrics (optional)

Metrics whose IDs end in `.pm2_5`, `.pm10`, or `.pm1_0` use EPA-style tier forcing instead of rolling baselines. Any slot can carry these — no special integration required.

## Persistence

Docker volume `./data`:

- `slot_registry.json` — your slot map
- `oracle_state.json` — baselines and force history (auto-managed)

## Offline bundle

```bash
./build-export.sh
```

Produces image + deploy tarball under `dist/` (not committed to git).

## Version

Engine **0.3.0**
