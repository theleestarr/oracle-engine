#!/usr/bin/env bash
# Build Docker image and optional offline bundle tarball.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
VERSION="${ORACLE_EXPORT_VERSION:-0.3.0}"
IMAGE="oracle-engine:${VERSION}"
DIST="$ROOT/dist"
BUNDLE="oracle-engine-export-${VERSION}"

mkdir -p "$DIST" "$ROOT/data"

echo "=== Generating starter slot registry ==="
python3 "$ROOT/scripts/generate_registry.py"

echo "=== Building Docker image: $IMAGE ==="
docker build -t "$IMAGE" -f "$ROOT/Dockerfile" "$ROOT"

echo "=== Saving image tarball ==="
docker save "$IMAGE" | gzip >"$DIST/${IMAGE//:/-}.tar.gz"

echo "=== Packing deploy bundle ==="
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

mkdir -p "$TMP/$BUNDLE"
cp "$ROOT/docker-compose.yml" "$TMP/$BUNDLE/"
cp "$ROOT/.env.example" "$TMP/$BUNDLE/.env.example"
cp "$ROOT/README.md" "$TMP/$BUNDLE/"
cp "$ROOT/Dockerfile" "$TMP/$BUNDLE/"
cp -r "$ROOT/data" "$TMP/$BUNDLE/"
cp -r "$ROOT/deploy" "$TMP/$BUNDLE/"
cp -r "$ROOT/scripts" "$TMP/$BUNDLE/"
cp -r "$ROOT/contracts" "$TMP/$BUNDLE/"
cp "$DIST/${IMAGE//:/-}.tar.gz" "$TMP/$BUNDLE/"

tar -czf "$DIST/${BUNDLE}.tar.gz" -C "$TMP" "$BUNDLE"

echo ""
echo "Export ready:"
echo "  Image:  $DIST/${IMAGE//:/-}.tar.gz"
echo "  Bundle: $DIST/${BUNDLE}.tar.gz"
