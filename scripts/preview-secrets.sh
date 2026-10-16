#!/usr/bin/env bash
# Generates everything a Replit *preview* deployment needs: throwaway keys,
# a preview key and a server secret. Prints the Replit secrets to paste and
# saves the throwaway seeds to .dev/preview.env (git-ignored) for seeding.
#
# Throwaway means throwaway: never reuse these keys for the real launch.
set -euo pipefail
cd "$(dirname "$0")/.."

PNPM="pnpm"
command -v pnpm >/dev/null 2>&1 || PNPM="npx -y pnpm@10"
mkdir -p .dev

if [[ -f .dev/preview.env ]]; then
  echo "Using the existing .dev/preview.env (delete it to generate new secrets)."
else
  {
    for NAME in ROOT EMERGENCY PROPRIETOR; do
      KEYS=$($PNPM --filter @workspace/scripts run --silent relay:keygen 2>/dev/null)
      echo "RELAY_${NAME}_PUBLIC_KEY=$(echo "$KEYS" | awk '/public:/ {print $2}')"
      echo "RELAY_${NAME}_SEED=$(echo "$KEYS" | awk '/seed:/ {print $2}')"
    done
    echo "RELAY_PREVIEW_KEY=$(openssl rand -hex 24)"
    echo "RELAY_SERVER_SECRET=$(openssl rand -hex 32)"
  } > .dev/preview.env
  chmod 600 .dev/preview.env
fi
set -a; source .dev/preview.env; set +a

cat <<SECRETS

================ Paste these into Replit → Secrets ================
RELAY_PREVIEW=1
RELAY_PREVIEW_KEY=${RELAY_PREVIEW_KEY}
RELAY_SERVER_SECRET=${RELAY_SERVER_SECRET}
RELAY_ROOT_PUBLIC_KEY=${RELAY_ROOT_PUBLIC_KEY}
RELAY_EMERGENCY_PUBLIC_KEY=${RELAY_EMERGENCY_PUBLIC_KEY}
RELAY_PROPRIETOR_PUBLIC_KEY=${RELAY_PROPRIETOR_PUBLIC_KEY}
RELAY_CERT_DELAY_HOURS=0
RELAY_MANIFEST_NOTICE_HOURS=1
RELAY_CHECKPOINT_SECONDS=10
====================================================================
(Public keys only. The seeds stay in .dev/preview.env on this machine.)

After deploying, load the demo data (run once per fresh database):

  ./scripts/preview-secrets.sh --seed https://<your-deployment>.replit.app

SECRETS

if [[ "${1:-}" == "--seed" ]]; then
  URL="${2:?usage: --seed https://<your-deployment>.replit.app}"
  echo "Seeding ${URL} ..."
  RELAY_URL="${URL%/}" $PNPM --filter @workspace/scripts run --silent relay:demo
fi
