// Root key ceremony (Charter §6.1–6.2). Signing can happen on an offline
// machine: `certify` and `revoke` print a signed act; `submit` posts it from
// an online one. The root seed is read from RELAY_ROOT_SEED and never sent.
//
//   RELAY_ROOT_SEED=... pnpm --filter @workspace/scripts run relay:root certify <ariaPublicKey> > act.json
//   RELAY_ROOT_SEED=... pnpm --filter @workspace/scripts run relay:root revoke <kid> "<reason>" > act.json
//   RELAY_URL=https://...  pnpm --filter @workspace/scripts run relay:root submit act.json
import { readFileSync } from "node:fs";
import {
  importSigningKey,
  makeAct,
  submitAct,
  type SignedAct,
} from "@workspace/relay-sdk";

const [command, ...args] = process.argv.slice(2);

function rootKey() {
  const seed = process.env["RELAY_ROOT_SEED"];
  if (!seed) throw new Error("RELAY_ROOT_SEED is required to sign");
  return importSigningKey(seed);
}

switch (command) {
  case "certify": {
    const [publicKey] = args;
    if (!publicKey) throw new Error("usage: certify <ariaPublicKey>");
    console.log(
      JSON.stringify(
        makeAct(rootKey(), { type: "aria.certify", publicKey }),
        null,
        2,
      ),
    );
    break;
  }
  case "revoke": {
    const [kid, reason] = args;
    if (!kid || !reason) throw new Error('usage: revoke <kid> "<reason>"');
    console.log(
      JSON.stringify(
        makeAct(rootKey(), { type: "aria.revoke", kid, reason }),
        null,
        2,
      ),
    );
    break;
  }
  case "submit": {
    const [file] = args;
    const url = process.env["RELAY_URL"];
    if (!file || !url)
      throw new Error("usage: RELAY_URL=... submit <act.json>");
    const act = JSON.parse(readFileSync(file, "utf8")) as SignedAct;
    console.log(JSON.stringify(await submitAct(url, act), null, 2));
    break;
  }
  default:
    console.error(
      "commands: certify <ariaPublicKey> | revoke <kid> <reason> | submit <act.json>",
    );
    process.exit(1);
}
