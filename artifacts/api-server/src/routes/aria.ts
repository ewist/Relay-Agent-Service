import { Router, type IRouter } from "express";
import {
  agentsTable,
  ariaKeysTable,
  ariaManifestsTable,
  checkpointsTable,
  db,
  ledgerTable,
  messagesTable,
  successionTable,
  type AriaManifest,
} from "@workspace/db";
import { asc, desc, inArray, sql } from "drizzle-orm";
import { currentAriaKey, currentManifest, platformStatus } from "../lib/aria";
import { baseAnchorInfo } from "../lib/base-anchor";
import { echoAgentId } from "../lib/echo";
import { HttpError } from "../lib/http-error";
import { config } from "../lib/config";

const router: IRouter = Router();

router.get("/aria/keys", async (_req, res) => {
  const [keys, current] = await Promise.all([
    db.select().from(ariaKeysTable).orderBy(asc(ariaKeysTable.certifiedAt)),
    currentAriaKey(),
  ]);
  res.json({
    rootPublicKey: config.rootPublicKey,
    emergencyPublicKey: config.emergencyPublicKey,
    proprietorPublicKey: config.proprietorPublicKey,
    currentKid: current?.kid ?? null,
    keys: keys.map((k) => ({
      ...k,
      certifiedAt: k.certifiedAt.toISOString(),
      effectiveAt: k.effectiveAt.toISOString(),
      revokedAt: k.revokedAt?.toISOString() ?? null,
    })),
  });
});

function serializeManifest(m: AriaManifest, currentHash: string | null) {
  return {
    hash: m.hash,
    ledgerSeq: m.ledgerSeq,
    publishedAt: m.publishedAt.toISOString(),
    effectiveAt: m.effectiveAt.toISOString(),
    current: m.hash === currentHash,
    document: JSON.parse(m.document) as Record<string, unknown>,
  };
}

router.get("/aria/manifest", async (_req, res) => {
  const manifest = await currentManifest();
  if (!manifest)
    throw new HttpError(404, "ARIA has not published a capability manifest");
  res.json(serializeManifest(manifest, manifest.hash));
});

router.get("/aria/manifests", async (_req, res) => {
  const [all, current] = await Promise.all([
    db
      .select()
      .from(ariaManifestsTable)
      .orderBy(desc(ariaManifestsTable.ledgerSeq)),
    currentManifest(),
  ]);
  res.json(all.map((m) => serializeManifest(m, current?.hash ?? null)));
});

// Aggregates only: safe to show anyone, reveals nothing about any agent.
router.get("/stats", async (_req, res) => {
  const [[agents], [messages], [ledger], [anchors]] = await Promise.all([
    db
      .select({
        total: sql<number>`count(*)::int`,
        active: sql<number>`count(*) filter (where ${agentsTable.status} = 'active')::int`,
      })
      .from(agentsTable),
    db.select({ inTransit: sql<number>`count(*)::int` }).from(messagesTable),
    db
      .select({
        entries: sql<number>`count(*)::int`,
        lastEntryAt: sql<Date | null>`max(${ledgerTable.at})`,
      })
      .from(ledgerTable),
    db
      .select({
        checkpoints: sql<number>`count(*)::int`,
        bitcoinConfirmed: sql<number>`count(*) filter (where ${checkpointsTable.otsStatus} = 'confirmed')::int`,
        latestBitcoinHeight: sql<
          number | null
        >`max(${checkpointsTable.otsBitcoinHeight})`,
        baseAnchored: sql<number>`count(${checkpointsTable.baseBlock})::int`,
      })
      .from(checkpointsTable),
  ]);
  res.json({
    agents: { total: agents!.total, active: agents!.active },
    messagesInTransit: messages!.inTransit,
    ledger: {
      entries: ledger!.entries,
      lastEntryAt: ledger!.lastEntryAt
        ? new Date(ledger!.lastEntryAt).toISOString()
        : null,
    },
    anchoring: { ...anchors!, base: baseAnchorInfo() },
  });
});

// Charter §8.3: computed on read, so the switch works even if no process is
// awake at the moment it trips.
router.get("/succession", async (_req, res) => {
  const [[statement], [checkin]] = await Promise.all([
    db
      .select()
      .from(successionTable)
      .orderBy(desc(successionTable.ledgerSeq))
      .limit(1),
    db
      .select({ at: ledgerTable.at })
      .from(ledgerTable)
      .where(
        inArray(ledgerTable.kind, [
          "proprietor.checkin",
          "proprietor.succession",
        ]),
      )
      .orderBy(desc(ledgerTable.seq))
      .limit(1),
  ]);
  if (!statement) {
    res.json({
      armed: false,
      statementHash: null,
      lastCheckinAt: checkin?.at.toISOString() ?? null,
      dueAt: null,
      releaseAt: null,
      released: false,
      statement: null,
    });
    return;
  }
  const last = checkin?.at ?? statement.committedAt;
  const dueAt = new Date(last.getTime() + config.checkinIntervalMs);
  const releaseAt = new Date(dueAt.getTime() + config.checkinGraceMs);
  const released = Date.now() >= releaseAt.getTime();
  res.json({
    armed: true,
    statementHash: statement.hash,
    lastCheckinAt: last.toISOString(),
    dueAt: dueAt.toISOString(),
    releaseAt: releaseAt.toISOString(),
    released,
    statement: released ? statement.statement : null,
  });
});

router.get("/status", async (_req, res) => {
  res.json({ ...(await platformStatus()), echoAgentId });
});

export default router;
