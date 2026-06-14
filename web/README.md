# Oracle Ring Web Renderer

TypeScript + canvas renderer for the **`web_1024`** profile (1024 slots, 4096 render vectors). Served as static files from the FastAPI engine in production; Vite dev server for local work.

## Run (development)

Start the backend first, then:

```bash
npm install
npm run dev
```

Open http://localhost:5173

The Vite dev server proxies `/oracle`, `/metrics`, and `/admin` to `http://localhost:8088` (override with `VITE_ORACLE_API` in `.env`).

## Build (production / node3)

Requires **Node.js 18+**. Ubuntu’s default `node` (v12) is too old — on node3 run `../node3-deploy/install-node.sh` once.

```bash
./build.sh
```

Or with a modern Node already on PATH: `npm install && npm run build`

Output goes to `web/dist/`. The engine serves it at `/` and `/spikes` on port 8088.

## Pages

| Route | File | Features |
|-------|------|----------|
| `/` | `index.html` + `src/main.ts` | Ring canvas, sectors, host filter, divergence panel, Oracle stack panel, dark mode |
| `/spikes` | `spikes.html` + `spikesMain.ts` | Sortable/reorderable spike table; heartbeat tab |

## Key modules

| Path | Role |
|------|------|
| `src/ringCanvas.ts` | Canvas draw loop, deformation |
| `src/ringMath.ts` | Label visibility, baseline gates |
| `src/ringStack.ts` | Oracle stack panel below ring |
| `src/units.ts` | Temperature °C/°F display |
| `src/theme.ts` | Dark mode CSS variables |

## Configuration

Ring behavior comes from `/oracle/state` (`render_profile`, `alert_threshold`, sector metadata). Column order on spikes persists in `localStorage` (`oracle-spikes-column-order`).

## Docs

- Hub operations: [docs/09_node3_hub.md](../docs/09_node3_hub.md)
- Force model: [docs/02_force_model.md](../docs/02_force_model.md)
