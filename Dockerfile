# Oracle Ring engine + static web UI.
# docker build -t oracle-engine:0.3.0 .

FROM node:20-alpine AS web
WORKDIR /build
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM python:3.11-slim-bookworm AS runtime

RUN apt-get update \
  && apt-get install -y --no-install-recommends curl \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app/oracle-ring

COPY backend/pyproject.toml backend/
COPY backend/oracle_engine backend/oracle_engine
RUN pip install --no-cache-dir -e ./backend

COPY --from=web /build/dist web/dist

ENV ORACLE_HOST=0.0.0.0 \
    ORACLE_PORT=8088 \
    ORACLE_REGISTRY_PATH=/data/slot_registry.json \
    ORACLE_STATE_PATH=/data/oracle_state.json \
    ORACLE_HABMON_SYNC=false \
    ORACLE_HOST_SYNC=false \
    ORACLE_META_SYNC=false

EXPOSE 8088

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD curl -sf http://127.0.0.1:8088/health >/dev/null || exit 1

CMD ["uvicorn", "oracle_engine.main:app", "--host", "0.0.0.0", "--port", "8088"]
