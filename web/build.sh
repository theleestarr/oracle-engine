#!/usr/bin/env bash
# Build web/dist — requires Node.js 18+ (TypeScript 5 / Vite 5).
set -eo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"

echo "=== build.sh ==="

MIN_NODE_MAJOR=18

node_major() {
  node -p "process.versions.node.split('.')[0]" 2>/dev/null || echo 0
}

ensure_node() {
  local major
  major="$(node_major)"

  if [[ "$major" -ge "$MIN_NODE_MAJOR" ]]; then
    return 0
  fi

  export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
  if [[ -s "$NVM_DIR/nvm.sh" ]]; then
    set +u
    # shellcheck disable=SC1091
    source "$NVM_DIR/nvm.sh"
    set -u
    if [[ -f "$ROOT/.nvmrc" ]]; then
      nvm install
      nvm use
    else
      nvm install 20
      nvm use 20
    fi
    major="$(node_major)"
    if [[ "$major" -ge "$MIN_NODE_MAJOR" ]]; then
      return 0
    fi
  fi

  echo "Node.js ${MIN_NODE_MAJOR}+ required (found v$(node -v 2>/dev/null || echo '?'))." >&2
  echo "On node3, run once: ~/oracle-ring/node3-deploy/install-node.sh" >&2
  exit 1
}

ensure_node
echo "Using node $(node -v)"
npm install
npm run build
