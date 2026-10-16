#!/usr/bin/env bash
# Launch keys for the real network. Unlike the preview script, nothing secret
# is printed: every secret goes to a file in .dev/launch/ (git-ignored, 0600),
# so nothing ends up in a terminal log or a chat by accident.
#
#   ./scripts/launch-keys.sh                    generate the keys (once)
#   ./scripts/launch-keys.sh deploy <0xOwner>   deploy RelayAnchor on Base
#                                               (fund the anchoring address first)
#
# After launch, move root.seed, emergency.seed and proprietor.seed offline
# (paper, hardware, password manager) and delete them from this machine.
set -euo pipefail
cd "$(dirname "$0")/.."

DIR="${RELAY_LAUNCH_DIR:-.dev/launch}"
PNPM="pnpm"
command -v pnpm >/dev/null 2>&1 || PNPM="npx -y pnpm@10"
umask 077

if [[ "${1:-}" == "deploy" ]]; then
  OWNER="${2:?usage: $0 deploy <0x your wallet address>}"
  [[ -f "$DIR/base.key" ]] || { echo "Run $0 first." >&2; exit 1; }
  [[ -f "$DIR/base.contract" ]] && {
    echo "Already deployed: $(cat "$DIR/base.contract")" >&2
    exit 1
  }
  OUT=$(RELAY_BASE_KEY=$(cat "$DIR/base.key") \
    $PNPM --filter @workspace/scripts run --silent relay:base deploy "$OWNER")
  echo "$OUT"
  echo "$OUT" | sed -nE 's/.*"contract": "(0x[0-9a-fA-F]{40})".*/\1/p' > "$DIR/base.contract"
  echo "RELAY_BASE_CONTRACT=$(cat "$DIR/base.contract")" >> "$DIR/replit-secrets.txt"
  echo
  echo "Added RELAY_BASE_CONTRACT to $DIR/replit-secrets.txt"
  exit 0
elif [[ $# -gt 0 ]]; then
  echo "usage: $0 [deploy <0xOwner>]" >&2
  exit 1
fi

if [[ -e "$DIR" ]]; then
  echo "$DIR already exists. These may be your real keys; refusing to overwrite." >&2
  exit 1
fi
mkdir -p "$DIR"

PUBLIC=()
for NAME in root emergency proprietor; do
  KEYS=$($PNPM --filter @workspace/scripts run --silent relay:keygen 2>/dev/null)
  echo "$KEYS" | awk '/seed:/ {print $2}' > "$DIR/$NAME.seed"
  PUB=$(echo "$KEYS" | awk '/public:/ {print $2}')
  echo "$PUB" > "$DIR/$NAME.public"
  UPPER=$(echo "$NAME" | tr a-z A-Z)
  PUBLIC+=("RELAY_${UPPER}_PUBLIC_KEY=$PUB")
done

BASE=$($PNPM --filter @workspace/scripts run --silent relay:base keygen 2>/dev/null)
echo "$BASE" | sed -nE 's/.*"privateKey": "(0x[0-9a-f]+)".*/\1/p' > "$DIR/base.key"
echo "$BASE" | sed -nE 's/.*"address": "(0x[0-9a-fA-F]+)".*/\1/p' > "$DIR/base.address"

{
  printf '%s\n' "${PUBLIC[@]}"
  echo "RELAY_SERVER_SECRET=$(openssl rand -hex 32)"
  echo "RELAY_BASE_KEY=$(cat "$DIR/base.key")"
} > "$DIR/replit-secrets.txt"

cat <<DONE
Launch keys written to $DIR/ (secrets are in files only, never printed):

  root.seed, emergency.seed, proprietor.seed   human keys: move offline after launch
  base.key                                     anchoring key: hot, keep only a few dollars on it
  replit-secrets.txt                           open it and copy each line into Replit Secrets

Public keys:
$(printf '  %s\n' "${PUBLIC[@]}")

Base anchoring address (fund with ~\$5 of ETH on the Base network):
  $(cat "$DIR/base.address")

Next: fund that address, then
  $0 deploy <0x your own wallet address>
DONE
