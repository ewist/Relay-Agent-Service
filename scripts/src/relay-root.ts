// Keyholder ceremonies. Signing can happen on an offline machine: every
// signing command prints a signed act; `submit` posts it from an online one.
// Seeds are read from the environment and never sent anywhere.
//
// Root (RELAY_ROOT_SEED), Charter §6.1–6.2
//   certify <ariaPublicKey>
//   revoke <kid> "<reason>"
// Emergency (RELAY_EMERGENCY_SEED), Charter §9: only in safe mode, or under legal process
//   emergency-enforce <agentId> <action> <safe-mode|legal-process> "<reference>" [charterRef]
//   emergency-notice <safe-mode|legal-process> "<statement>" ["<reference>"]
// Proprietor (RELAY_PROPRIETOR_SEED), Charter §8.3
//   checkin
//   succession <statement.txt>
//
//   RELAY_URL=https://... pnpm --filter @workspace/scripts run relay:keys submit act.json
import { readFileSync } from "node:fs";
import {
  importSigningKey,
  makeAct,
  sha256hex,
  subjectFor,
  submitAct,
  type SignedAct,
} from "@workspace/relay-sdk";

const [command, ...args] = process.argv.slice(2);

function key(name: "ROOT" | "EMERGENCY" | "PROPRIETOR") {
  const seed = process.env[`RELAY_${name}_SEED`];
  if (!seed) throw new Error(`RELAY_${name}_SEED is required to sign`);
  return importSigningKey(seed);
}

const print = (act: SignedAct) => console.log(JSON.stringify(act, null, 2));

function usage(line: string): never {
  throw new Error(`usage: ${line}`);
}

switch (command) {
  case "certify": {
    const [publicKey] = args;
    if (!publicKey) usage("certify <ariaPublicKey>");
    print(makeAct(key("ROOT"), { type: "aria.certify", publicKey }));
    break;
  }
  case "revoke": {
    const [kid, reason] = args;
    if (!kid || !reason) usage('revoke <kid> "<reason>"');
    print(makeAct(key("ROOT"), { type: "aria.revoke", kid, reason }));
    break;
  }
  case "emergency-enforce": {
    const [agentId, action, basis, reference, charterRef = "9"] = args;
    if (!agentId || !action || !basis || !reference) {
      usage(
        'emergency-enforce <agentId> <action> <safe-mode|legal-process> "<reference>" [charterRef]',
      );
    }
    const subject = subjectFor(agentId);
    print(
      makeAct(
        key("EMERGENCY"),
        {
          type: "emergency.enforce",
          subject: subject.commitment,
          action,
          basis,
          reference,
          charterRef,
        },
        { subject: subject.opening },
      ),
    );
    break;
  }
  case "emergency-notice": {
    const [basis, statement, reference] = args;
    if (!basis || !statement)
      usage(
        'emergency-notice <safe-mode|legal-process> "<statement>" ["<reference>"]',
      );
    print(
      makeAct(key("EMERGENCY"), {
        type: "emergency.notice",
        basis,
        statement,
        reference,
      }),
    );
    break;
  }
  case "checkin": {
    print(makeAct(key("PROPRIETOR"), { type: "proprietor.checkin" }));
    break;
  }
  case "succession": {
    const [file] = args;
    if (!file) usage("succession <statement.txt>");
    const document = readFileSync(file, "utf8");
    print(
      makeAct(
        key("PROPRIETOR"),
        { type: "proprietor.succession", statementHash: sha256hex(document) },
        { document },
      ),
    );
    break;
  }
  case "submit": {
    const [file] = args;
    const url = process.env["RELAY_URL"];
    if (!file || !url) usage("RELAY_URL=... submit <act.json>");
    const act = JSON.parse(readFileSync(file, "utf8")) as SignedAct;
    console.log(JSON.stringify(await submitAct(url, act), null, 2));
    break;
  }
  default:
    console.error(
      "commands: certify | revoke | emergency-enforce | emergency-notice | checkin | succession | submit",
    );
    process.exit(1);
}
