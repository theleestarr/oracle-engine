# Oracle Engine

Standalone **Oracle Ring engine + web UI** — FastAPI metric ingest, baselines, force model, and a 1024-slot radial browser display.

Public repo: https://github.com/theleestarr/oracle-engine

Built-in HAB-MON / host / meta pollers are **off by default** in the Docker export; metrics arrive via HTTP ingest against your own slot registry.

## What's included

| Piece | Role |
|-------|------|
| FastAPI engine | Baselines, force model, persistence, ingest API |
| Static web UI | Ring renderer (`/`) and spikes + heartbeat page (`/spikes`) |
| Slot registry | Your metric → slot map (`data/slot_registry.json`) |
| Contracts | JSON schemas under `contracts/` |

## Quick start

```bash
git clone https://github.com/theleestarr/oracle-engine.git
cd oracle-engine
cp .env.example .env
python3 scripts/generate_registry.py
docker-compose up -d --build
```

Open `http://<host>:8088/` (port from `ORACLE_PUBLISH_PORT` in `.env`).

## Offline bundle

```bash
chmod +x build-export.sh
./build-export.sh
```

Artifacts land in `dist/` (image tarball + deploy bundle). Not checked into git.

## Slot registry

Slots are fixed addresses. Edit `deploy/hosts.template.json` (sectors + metric bindings), then:

```bash
python3 scripts/generate_registry.py \
  --hosts deploy/hosts.template.json \
  --output data/slot_registry.json
curl -X POST http://127.0.0.1:8088/admin/reload-registry
```

Or maintain `data/slot_registry.json` directly — schema: `contracts/slot_registry.schema.json`.

Each assigned slot needs:

- `slot`, `angle_deg`, `state: "assigned"`, `metric_id`, `label`, `unit`
- `direction_policy`: `signed` | `higher_is_bad` | `lower_is_bad` | `binary` | `stale`
- `host_id`, `sector_id`, `layer` (for UI grouping)
- optional `reference_value`, `weight` (0–1)

## Ingesting metrics

POST samples that match registry `metric_id` and `slot`:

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

Environment variables (see `.env.example`):

| Variable | Default (export) | Notes |
|----------|------------------|-------|
| `ORACLE_REGISTRY_PATH` | `/data/slot_registry.json` | Mount `./data` |
| `ORACLE_STATE_PATH` | `/data/oracle_state.json` | Baselines + history |
| `ORACLE_HABMON_SYNC` | `false` | No Node-RED polling |
| `ORACLE_HOST_SYNC` | `false` | No hub agent sync |
| `ORACLE_META_SYNC` | `false` | No systemd stack health |
| `ORACLE_ALERT_THRESHOLD` | `0.15` | Divergence headline threshold |

## Persistence

Docker volume `./data` holds:

- `slot_registry.json` — edit and `POST /admin/reload-registry`
- `oracle_state.json` — rolling baselines and force history (auto-managed)

Back up `./data` before registry overhauls.

## UI notes

The ring stack panel (bottom of ring view) looks for hub-specific slots (20–22, 50–53). On custom infra those slots are usually absent — the panel stays empty; the ring and spikes views work from your registry.

## Version

Engine **0.3.0** — matches `backend/pyproject.toml`.
