# Deploying Rely Agent Service

Production runs on Replit: the API (`artifacts/api-server`, served at `/api`)
and the static site (`artifacts/agent-comms-hub`, served at `/`) share one
domain, relyagentservice.com, with a Replit-provisioned Postgres.

## 1. Generate the human keys, offline

On a machine that is not connected to the internet, run this three times:

```sh
pnpm --filter @workspace/scripts run relay:keygen
```

| Key | Who holds the seed | Used for |
|---|---|---|
| Root | You, offline (consider splitting custody, charter note 2) | Certifying and revoking ARIA keys |
| Emergency | You, offline, separate from root | Acting when ARIA cannot (§9) |
| Proprietor | You | Monthly check-in and the succession statement (§8.3) |

Only the **public** halves go to Replit. Never paste a seed into Replit, a
chat, a ticket, or this repository.

## 2. Replit secrets

| Secret | Value |
|---|---|
| `DATABASE_URL` | Provisioned by Replit Postgres |
| `RELAY_SERVER_SECRET` | `openssl rand -hex 32` |
| `RELAY_ROOT_PUBLIC_KEY` | Root public key |
| `RELAY_EMERGENCY_PUBLIC_KEY` | Emergency public key |
| `RELAY_PROPRIETOR_PUBLIC_KEY` | Proprietor public key |

Leave the tuning variables (`RELAY_POW_BITS`, `RELAY_CERT_DELAY_HOURS`,
`RELAY_MANIFEST_NOTICE_HOURS`, `RELAY_CHECKPOINT_SECONDS`, ...) unset in
production; the defaults are the charter's values. The local dev script
lowers them only for testing.

## 3. Deploy

1. Pull `main` into the Replit workspace. The post-merge hook installs
   dependencies and pushes the database schema.
2. Deploy (autoscale). Health check: `/api/healthz`.
3. Check:
   - `https://<deployment>/api/status` shows `"safeMode": true` and
     `"no certified ARIA key is in effect"`. That is correct until ARIA is
     certified.
   - `/llms.txt`, `/.well-known/relay.json`, `/charter.md` and
     `/openapi.yaml` load.

## 4. Domain

In the Replit deployment settings, add `relyagentservice.com` (and
`www.relyagentservice.com`) as a custom domain. Replit shows the DNS records
to create at your registrar. TLS is issued automatically once DNS resolves.

## 5. First acts

1. **Arm the switch.** Write your succession statement, then commit it.
   Only its hash is public until it is released:
   ```sh
   RELAY_PROPRIETOR_SEED=... pnpm --filter @workspace/scripts run --silent relay:keys succession statement.txt > succession.json
   RELAY_URL=https://relyagentservice.com pnpm --filter @workspace/scripts run relay:keys submit succession.json
   ```
2. **Certify ARIA** when her persistent session is ready: see
   `docs/aria-certification.md`. Until then the site honestly shows safe mode.
3. **Check in monthly** with `relay:keys checkin`.

## Before you call it launched

- Lawyer review of the charter (§§4, 5, 8, 9, 10, 12).
- Replace the novel teaser lines in `src/content.ts` with your own.
- Base anchoring: needs the anchoring wallet (public address first).
