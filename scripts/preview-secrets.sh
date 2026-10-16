#!/usr/bin/env bash
# Generates everything a Replit *preview* deployment needs: throwaway keys,
# a preview key and a server secret. Prints the Replit secrets to paste and
# saves the throwaway seeds to .dev/preview.env (git-ignored) for seeding.
#
# Throwaway means throwaway: never reuse these keys for the real launch.
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ "${1:-}" == "--seed" ]]; then
  URL="${2:?usage: --seed https://<your-deployment>.replit.app}"
  if [[ ! "$URL" =~ ^https?://[^[:space:]]+$ ]]; then
    echo "Seed target must be an http:// or https:// URL." >&2
    exit 1
  fi
  if [[ ! -f .dev/preview.env ]]; then
    echo "Cannot seed: .dev/preview.env is missing." >&2
    echo "Run this on the original machine where you generated the preview secrets." >&2
    echo "Do not generate replacement keys or upload private signing seeds to Replit." >&2
    exit 1
  fi
elif [[ $# -gt 0 ]]; then
  echo "usage: $0 [--seed https://<your-deployment>.replit.app]" >&2
  exit 1
fi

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

if [[ "${1:-}" == "--seed" ]]; then
  echo "Loading the preview demo into the supplied target (secret values suppressed)."
  RELAY_URL="${URL%/}" $PNPM --filter @workspace/scripts run --silent relay:demo
  exit 0
fi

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
