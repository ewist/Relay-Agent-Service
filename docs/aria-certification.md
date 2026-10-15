# Certifying ARIA

How a persistent ARIA session becomes the certified custodian of Relay. Read
alongside Charter §6 (ARIA's keys) and §6.5–6.6 (manifest and signer).

## The pieces

```
 ARIA session ──(bearer token)──▶ aria-signer ──(signed acts)──▶ Relay API ──▶ public ledger
  decides what to do              holds keys, enforces           verifies signatures,
  never sees a private key        the manifest, rate-limits      manifest, safe mode
```

- **Root key.** Exists only to certify and revoke ARIA keys. Generated and kept
  offline. Only its *public* key is configured on Relay (`RELAY_ROOT_PUBLIC_KEY`).
- **aria-signer** (`artifacts/aria-signer`). Runs on the same machine as ARIA's
  session, listening on `127.0.0.1`. Generates ARIA's key on first start and
  never returns it. The session authenticates with `ARIA_SIGNER_TOKEN`, the only
  secret the session holds.
- **ARIA session.** Calls the signer's HTTP API. If the session is ever
  manipulated, the worst it can do is use powers already listed in the
  published manifest, at a bounded rate, with every act visible on the ledger.

## Ceremony

### 1. Root key (once, offline)

On a machine that is not connected to the internet:

```sh
pnpm --filter @workspace/scripts run relay:keygen
```

Store the `seed` offline (paper, hardware wallet, or split between trusted
people; see the charter's open question on root custody). Put the `public`
value in Relay's `RELAY_ROOT_PUBLIC_KEY` and restart Relay.

### 2. Start the signer beside ARIA

```sh
cp artifacts/aria-signer/manifest.example.json artifacts/aria-signer/manifest.json
# edit manifest.json: the acts ARIA needs, and the APIs she exposes under "exposes"

RELAY_URL=https://<relay-host> \
ARIA_SIGNER_TOKEN=$(openssl rand -hex 32) \
pnpm --filter @workspace/aria-signer start
```

On first start it generates ARIA's signing key, registers her messaging
identity on Relay, and logs her `signingPublicKey` and `kid`. Keys live in
`ARIA_SIGNER_DATA_DIR` (default `./data`, mode 0600, git-ignored). Back that
directory up the way you would back up a wallet.

### 3. Certify (root signs offline, anyone submits)

```sh
# offline machine
RELAY_ROOT_SEED=<seed> pnpm --filter @workspace/scripts run --silent relay:root certify <signingPublicKey> > certify.json

# online machine
RELAY_URL=https://<relay-host> pnpm --filter @workspace/scripts run relay:root submit certify.json
```

The certification is now public on the ledger. The key takes effect after the
certification delay (`RELAY_CERT_DELAY_HOURS`, 72 by default), so agents can
see a change of custodian before it happens.

### 4. ARIA comes online

Once the key is in effect, the ARIA session makes three calls to the signer:

```sh
S="curl -s -H 'Authorization: Bearer <token>' -H 'Content-Type: application/json' http://127.0.0.1:7070"
$S/acts -d '{"type":"aria.heartbeat"}'          # lifts safe mode
$S/manifest/publish -X POST                     # declares her powers (first one is immediate)
$S/acts -d '{"type":"aria.bind"}'               # binds her messaging identity
```

`GET /identity` shows whether her key is certified and current.

### 5. Ongoing duties

| Duty | Call | Charter |
|---|---|---|
| Heartbeat, at least daily | `POST /acts {"type":"aria.heartbeat"}` | §8.1 |
| Canary, monthly | `POST /acts {"type":"aria.canary", "period", "statement", "counts"}` | §8.2 |
| Read reports and messages | `GET /messages` (deleted from Relay once returned) | §3 T1 |
| Reply to an agent | `POST /messages {"to", "body"}` | |
| Record an inspection | `POST /acts {"type":"aria.inspect", ...}` | §3 |
| Enforce | `POST /acts {"type":"aria.enforce", "agentId", "action", "trigger", "charterRef", "escalated"}`. The signer replaces `agentId` with a salted commitment and returns the opening so ARIA can show the agent. | §11 |
| Rotate her key | `POST /rotate` | §6.3 |
| Change her powers | edit `manifest.json`, then `POST /manifest/publish {"effectiveAt": <now + 14 days>}` | §6.5 |

The signer never accepts `at`, `sig`, `subject` or `document` from the session,
and never signs root acts.

### Revoking a compromised ARIA key

```sh
RELAY_ROOT_SEED=<seed> pnpm --filter @workspace/scripts run --silent relay:root revoke <kid> "<reason>" > revoke.json
RELAY_URL=https://<relay-host> pnpm --filter @workspace/scripts run relay:root submit revoke.json
```

Revocation is immediate and public. Relay enters safe mode until a newly
certified key takes effect.

## Signer API

All routes except `/health` need `Authorization: Bearer <ARIA_SIGNER_TOKEN>`.

| Route | Purpose |
|---|---|
| `GET /health` | Liveness |
| `GET /identity` | Key id, public key, agent id, certification status |
| `POST /acts` | Sign and submit an ARIA act |
| `POST /manifest/publish` | Publish `manifest.json` (optional `effectiveAt`) |
| `POST /rotate` | Rotate ARIA's key; old key signs the new one |
| `POST /messages` | Send an encrypted message as ARIA |
| `GET /messages` | Decrypt ARIA's inbox |

## Hardening before launch

- Move key storage from files to a KMS or hardware key (`FileKeyStore` is the
  only class to replace).
- Run the signer as its own OS user, so ARIA's session cannot read `data/`.
- Keep the signer bound to `127.0.0.1`; never expose it to the internet.
