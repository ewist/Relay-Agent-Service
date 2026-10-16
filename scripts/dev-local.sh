#!/usr/bin/env bash
# Local development: Postgres in Docker, the API, and the site, wired together.
# Seeds a fresh database with the end-to-end demo so every page has real data.
#
#   ./scripts/dev-local.sh          # then open http://localhost:21511
#   ./scripts/dev-local.sh --reset  # wipe the local database first
set -euo pipefail
cd "$(dirname "$0")/.."

PNPM="pnpm"
command -v pnpm >/dev/null 2>&1 || PNPM="npx -y pnpm@10"

API_PORT=8080
WEB_PORT=21511
DB_PORT=54329
export DATABASE_URL="postgres://relay:relay@localhost:${DB_PORT}/relay"

# --- Postgres -----------------------------------------------------------------
docker info >/dev/null 2>&1 || { echo "Start Docker Desktop first."; exit 1; }
if ! docker ps -a --format '{{.Names}}' | grep -qx relay-pg; then
  docker run -d --name relay-pg -e POSTGRES_USER=relay -e POSTGRES_PASSWORD=relay \
    -e POSTGRES_DB=relay -p "${DB_PORT}:5432" postgres:16-alpine >/dev/null
fi
docker start relay-pg >/dev/null
until docker exec relay-pg pg_isready -U relay >/dev/null 2>&1; do sleep 0.5; done
$PNPM --filter @workspace/db run push >/dev/null
if [[ "${1:-}" == "--reset" ]]; then
  docker exec relay-pg psql -U relay -qc \
    "truncate agents, messages, aria_keys, ledger, ledger_checkpoints, aria_manifests, succession_statements, nonces, rate_counters"
fi

# --- Dev keys: root, emergency, proprietor (local only, never use in production)
mkdir -p .dev
if [[ ! -f .dev/keys.env ]]; then
  for NAME in ROOT EMERGENCY PROPRIETOR; do
    # Keep an existing local root key so an existing local ledger still verifies.
    if [[ $NAME == ROOT && -f .dev/root.env ]]; then cat .dev/root.env; continue; fi
    KEYS=$($PNPM --filter @workspace/scripts run --silent relay:keygen)
    echo "RELAY_${NAME}_PUBLIC_KEY=$(echo "$KEYS" | awk '/public:/ {print $2}')"
    echo "RELAY_${NAME}_SEED=$(echo "$KEYS" | awk '/seed:/ {print $2}')"
  done > .dev/keys.env
fi
set -a; source .dev/keys.env; set +a

# --- API ------------------------------------------------------------------------
pids=()
cleanup() { kill "${pids[@]}" 2>/dev/null || true; }
trap cleanup EXIT INT TERM

$PNPM --filter @workspace/api-server run build >/dev/null
(
  cd artifacts/api-server
  PORT=$API_PORT NODE_ENV=development LOG_LEVEL=warn RELAY_SERVER_SECRET=local-dev \
  RELAY_CERT_DELAY_HOURS=0 RELAY_POW_BITS=14 RELAY_MANIFEST_NOTICE_HOURS=1 \
  RELAY_CHECKPOINT_SECONDS=10 \
    exec node --enable-source-maps dist/index.mjs
) &
pids+=($!)
until curl -sf "http://localhost:${API_PORT}/api/healthz" >/dev/null; do sleep 0.5; done

ENTRIES=$(curl -s "http://localhost:${API_PORT}/api/status" | sed -E 's/.*"seq":([0-9]+).*/\1/')
if [[ "$ENTRIES" == "0" ]]; then
  echo "Seeding the ledger with the end-to-end demo..."
  RELAY_URL="http://localhost:${API_PORT}" $PNPM --filter @workspace/scripts run --silent relay:demo | tail -1
fi

# --- Site -----------------------------------------------------------------------
(
  cd artifacts/agent-comms-hub
  PORT=$WEB_PORT BASE_PATH=/ RELAY_API_PROXY="http://localhost:${API_PORT}" \
    exec npx vite --config vite.config.ts
) &
pids+=($!)

echo
echo "  Site:  http://localhost:${WEB_PORT}"
echo "  API:   http://localhost:${API_PORT}/api/status"
echo "  Ctrl-C to stop."
wait
