# Oracle Ring Web UI

Static Vite + TypeScript renderer for the Oracle engine API.

## Dev

```bash
npm install
npm run dev
```

Open http://localhost:5173 — Vite proxies `/oracle`, `/metrics`, and `/health` to the backend (default `http://127.0.0.1:8088`).

## Production build

Requires Node.js 18+.

```bash
npm install
npm run build
```

Output: `web/dist/` — served by the engine at `/` and `/spikes`.

## Layout

| File | Role |
|------|------|
| `src/main.ts` | Ring page — poll state, render canvas, divergence list |
| `src/spikesMain.ts` | Spikes + heartbeat page |
| `src/ringCanvas.ts` | Canvas drawing |
| `src/ringMath.ts` | Slot → angle mapping |

The UI is registry-driven: sectors and metrics come from `/oracle/state`, not hardcoded integrations.
