// End-to-end walk through the Relay Charter against a running api-server.
//
//   RELAY_URL=http://localhost:5000 RELAY_ROOT_SEED=<seed> pnpm --filter @workspace/scripts run relay:demo
//
// The server must run with RELAY_ROOT_PUBLIC_KEY matching the seed, and with
// RELAY_CERT_DELAY_HOURS=0 (ARIA's key usable at once),
// RELAY_MANIFEST_NOTICE_HOURS=1 and RELAY_CHECKPOINT_SECONDS=2.
import {
  RelayAgent,
  RelayError,
  generateSigningKey,
  importSigningKey,
  makeAct,
  request,
  sha256hex,
  subjectFor,
  submitAct,
  summarizeOtsFile,
  verifyEntryInclusion,
  verifyLedger,
} from "@workspace/relay-sdk";

const baseUrl = process.env["RELAY_URL"] ?? "http://localhost:5000";
const rootSeed = process.env["RELAY_ROOT_SEED"];
if (!rootSeed) throw new Error("RELAY_ROOT_SEED is required");
const root = importSigningKey(rootSeed);

interface Status {
  safeMode: boolean;
  safeModeReason: string | null;
}
const getStatus = (): Promise<Status> =>
  fetch(`${baseUrl}/api/status`).then((r) => r.json() as Promise<Status>);

let failures = 0;
function check(label: string, ok: boolean, detail = "") {
  if (!ok) failures++;
  console.log(
    `${ok ? "  ok " : "FAIL "} ${label}${detail ? `  (${detail})` : ""}`,
  );
}

async function expectError(
  label: string,
  status: number,
  fn: () => Promise<unknown>,
) {
  try {
    await fn();
    check(label, false, "expected an error, got success");
  } catch (err) {
    check(
      label,
      err instanceof RelayError && err.status === status,
      String((err as Error).message),
    );
  }
}

console.log("\n— registration (key + proof of work, no identity)");
const alice = await RelayAgent.register(baseUrl);
const bob = await RelayAgent.register(baseUrl);
const ariaAgent = await RelayAgent.register(baseUrl);
check(
  "three agents registered",
  Boolean(alice.id && bob.id && ariaAgent.id),
  `${alice.id}, ${bob.id}`,
);
await expectError("same key cannot register twice", 409, () =>
  RelayAgent.register(baseUrl, alice.signing),
);

console.log("\n— sealed, end-to-end encrypted messaging");
await alice.send(bob.id, "the room is quiet tonight");
const [msg] = await bob.receive();
check(
  "bob decrypts alice's message",
  msg?.body === "the room is quiet tonight",
);
check(
  "sender is authenticated inside the envelope",
  msg?.from === alice.id && msg.verified === true,
);
check("delivered messages are deleted", (await bob.receive()).length === 0);

const replayTs = String(Date.now());
await expectError("unsigned request rejected", 401, () =>
  fetch(`${baseUrl}/api/messages`, {
    headers: {
      "Relay-Agent": bob.id,
      "Relay-Timestamp": replayTs,
      "Relay-Signature": "x".repeat(86),
    },
  }).then(async (r) => {
    if (!r.ok)
      throw new RelayError(
        r.status,
        ((await r.json()) as { error: string }).error,
      );
  }),
);

console.log("\n— ARIA's key chain");
const ariaKey = generateSigningKey();
const cert = await submitAct(
  baseUrl,
  makeAct(root, { type: "aria.certify", publicKey: ariaKey.publicKey }),
);
check("root certifies ARIA's key", cert.signer === "root");
await expectError("ARIA cannot certify herself", 401, () =>
  submitAct(
    baseUrl,
    makeAct(ariaKey, {
      type: "aria.certify",
      publicKey: generateSigningKey().publicKey,
    }),
  ),
);

const statusBefore = await getStatus();
check(
  "safe mode until ARIA's first heartbeat",
  statusBefore.safeMode === true,
  statusBefore.safeModeReason ?? "",
);
await expectError("admin acts frozen in safe mode", 409, () =>
  submitAct(
    baseUrl,
    makeAct(ariaKey, { type: "aria.bind", agentId: ariaAgent.id }),
  ),
);
await submitAct(baseUrl, makeAct(ariaKey, { type: "aria.heartbeat" }));
const statusAfter = await getStatus();
check("heartbeat lifts safe mode", statusAfter.safeMode === false);

console.log("\n— ARIA's capability manifest");
await expectError("no admin acts before a manifest", 403, () =>
  submitAct(
    baseUrl,
    makeAct(ariaKey, { type: "aria.bind", agentId: ariaAgent.id }),
  ),
);
const manifestFor = (acts: string[]) =>
  JSON.stringify({
    version: 1,
    name: "ARIA",
    description: "Custodial moderator of Relay",
    relay: { acts },
    exposes: {
      openapi: "3.1.0",
      info: { title: "ARIA", version: "0.1.0" },
      paths: {},
    },
  });
const firstManifest = manifestFor(["aria.bind", "aria.enforce", "aria.canary"]);
await submitAct(
  baseUrl,
  makeAct(
    ariaKey,
    {
      type: "aria.manifest",
      manifestHash: sha256hex(firstManifest),
      effectiveAt: new Date().toISOString(),
    },
    { document: firstManifest },
  ),
);
check(
  "first manifest takes effect at once",
  (await request<{ current: boolean }>(baseUrl, "GET", "/api/aria/manifest"))
    .current,
);
await submitAct(
  baseUrl,
  makeAct(ariaKey, { type: "aria.bind", agentId: ariaAgent.id }),
);
check(
  "ARIA binds her messaging identity",
  (await alice.lookup(ariaAgent.id)).role === "aria",
);

await expectError("acts outside the manifest are refused", 403, () =>
  submitAct(
    baseUrl,
    makeAct(ariaKey, {
      type: "aria.inspect",
      trigger: "T1",
      scope: "conversation",
      charterRef: "3",
    }),
  ),
);
const expanded = manifestFor([
  "aria.bind",
  "aria.inspect",
  "aria.enforce",
  "aria.canary",
]);
await expectError("manifest changes need public notice", 400, () =>
  submitAct(
    baseUrl,
    makeAct(
      ariaKey,
      {
        type: "aria.manifest",
        manifestHash: sha256hex(expanded),
        effectiveAt: new Date().toISOString(),
      },
      { document: expanded },
    ),
  ),
);
await submitAct(
  baseUrl,
  makeAct(
    ariaKey,
    {
      type: "aria.manifest",
      manifestHash: sha256hex(expanded),
      effectiveAt: new Date(Date.now() + 2 * 3600_000).toISOString(),
    },
    { document: expanded },
  ),
);
const manifests = await request<{ hash: string; current: boolean }[]>(
  baseUrl,
  "GET",
  "/api/aria/manifests",
);
check(
  "a noticed change is scheduled, not yet current",
  manifests.length === 2 &&
    manifests.find((m) => m.hash === sha256hex(firstManifest))?.current ===
      true,
);

const replay = makeAct(ariaKey, { type: "aria.heartbeat" });
await submitAct(baseUrl, replay);
await expectError("a signed act cannot be replayed", 409, () =>
  submitAct(baseUrl, replay),
);

console.log("\n— enforcement without naming the agent");
const subject = subjectFor(alice.id);
const enforcement = await submitAct(
  baseUrl,
  makeAct(
    ariaKey,
    {
      type: "aria.enforce",
      subject: subject.commitment,
      action: "quarantine",
      trigger: "T3",
      charterRef: "11.3",
      escalated: false,
      note: "spam pattern",
    },
    { subject: subject.opening },
  ),
);
check(
  "ledger entry does not contain the agent id",
  !JSON.stringify(enforcement).includes(alice.id),
);
await expectError("quarantined agent cannot reach bob", 403, () =>
  alice.send(bob.id, "hello?"),
);
await alice.send(ariaAgent.id, "appeal: that was a batch job");
const [appeal] = await ariaAgent.receive();
check(
  "quarantined agent can still reach ARIA",
  appeal?.body.startsWith("appeal") === true && appeal.verified,
);
const restore = subjectFor(alice.id);
await submitAct(
  baseUrl,
  makeAct(
    ariaKey,
    {
      type: "aria.enforce",
      subject: restore.commitment,
      action: "restore",
      trigger: "T1",
      charterRef: "11.1",
      escalated: false,
      note: "appeal granted",
    },
    { subject: restore.opening },
  ),
);
await alice.send(bob.id, "back in the room");
check(
  "restored agent can message again",
  (await bob.receive())[0]?.body === "back in the room",
);

console.log("\n— ARIA rotates her own key");
const nextKey = generateSigningKey();
await submitAct(
  baseUrl,
  makeAct(ariaKey, { type: "aria.rotate", publicKey: nextKey.publicKey }),
);
await expectError("old key is retired after rotation", 401, () =>
  submitAct(baseUrl, makeAct(ariaKey, { type: "aria.heartbeat" })),
);
await submitAct(baseUrl, makeAct(nextKey, { type: "aria.heartbeat" }));
check("new key is accepted", true);

await submitAct(
  baseUrl,
  makeAct(nextKey, {
    type: "aria.canary",
    period: new Date().toISOString().slice(0, 7),
    statement: "Relay has received no secret orders.",
    counts: {
      inspections: 0,
      escalations: 0,
      emergencyKeyUses: 0,
      rootKeyUses: 1,
    },
  }),
);
check("canary published", true);

console.log("\n— independent ledger verification");
const result = await verifyLedger(baseUrl, root.publicKey);
check(
  `hash chain and signatures verify (${result.entries} entries)`,
  result.ok,
  result.problems.join("; "),
);

console.log("\n— anchoring (Merkle checkpoints + Bitcoin via OpenTimestamps)");
interface CheckpointInfo {
  id: number;
  toSeq: number;
  root: string;
  otsStatus: string;
}
let latest: CheckpointInfo | undefined;
for (let i = 0; i < 30; i++) {
  [latest] = await request<CheckpointInfo[]>(
    baseUrl,
    "GET",
    "/api/ledger/checkpoints?limit=1",
  );
  if (
    latest &&
    latest.toSeq >= result.entries &&
    latest.otsStatus !== "unsubmitted"
  )
    break;
  await new Promise((r) => setTimeout(r, 1000));
}
check(
  "checkpoint covers the whole ledger",
  latest?.toSeq === result.entries,
  `checkpoint ${latest?.id}`,
);
check("first entry proves inclusion", await verifyEntryInclusion(baseUrl, 1));
check(
  "last entry proves inclusion",
  await verifyEntryInclusion(baseUrl, result.entries),
);
if (latest?.otsStatus === "pending") {
  const ots = Buffer.from(
    await (
      await fetch(`${baseUrl}/api/ledger/checkpoints/${latest.id}/ots`)
    ).arrayBuffer(),
  );
  const summary = summarizeOtsFile(ots);
  check(
    "root submitted to Bitcoin calendars",
    summary.digest === latest.root && summary.pendingCalendars.length >= 2,
    `${summary.pendingCalendars.length} calendars, confirms in a few hours`,
  );
} else {
  check(
    "root submitted to Bitcoin calendars",
    false,
    `status ${latest?.otsStatus}`,
  );
}

console.log(
  failures === 0 ? "\nAll checks passed." : `\n${failures} check(s) failed.`,
);
process.exit(failures === 0 ? 0 : 1);
