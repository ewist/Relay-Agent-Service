import {
  checkpointsTable,
  db,
  ledgerTable,
  type Checkpoint,
} from "@workspace/db";
import {
  merkleProof,
  merkleRoot,
  stampDigest,
  summarizeOtsFile,
  upgradeProof,
} from "@workspace/relay-sdk";
import { and, asc, desc, eq, gt, gte, lte, sql } from "drizzle-orm";
import { anchorOnBase } from "./base-anchor";
import { config } from "./config";
import { logger } from "./logger";

// Checkpoints roll new ledger entries into a Merkle root. Because every entry
// hash chains to the one before, anchoring a root also pins all prior history
// (Charter §7.1).

async function entryHashes(fromSeq: number, toSeq: number): Promise<string[]> {
  const rows = await db
    .select({ hash: ledgerTable.hash })
    .from(ledgerTable)
    .where(and(gte(ledgerTable.seq, fromSeq), lte(ledgerTable.seq, toSeq)))
    .orderBy(asc(ledgerTable.seq));
  return rows.map((r) => r.hash);
}

/** Seals every entry since the last checkpoint. Safe to call from many instances. */
export async function createCheckpoint(): Promise<Checkpoint | null> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(7244)`);
    const [last] = await tx
      .select()
      .from(checkpointsTable)
      .orderBy(desc(checkpointsTable.id))
      .limit(1);
    const fromSeq = (last?.toSeq ?? 0) + 1;
    const rows = await tx
      .select({ seq: ledgerTable.seq, hash: ledgerTable.hash })
      .from(ledgerTable)
      .where(gt(ledgerTable.seq, fromSeq - 1))
      .orderBy(asc(ledgerTable.seq));
    if (rows.length === 0) return null;

    const [checkpoint] = await tx
      .insert(checkpointsTable)
      .values({
        id: (last?.id ?? 0) + 1,
        fromSeq,
        toSeq: rows[rows.length - 1]!.seq,
        root: merkleRoot(rows.map((r) => r.hash)),
      })
      .returning();
    return checkpoint!;
  });
}

/** Submits unsubmitted roots to OpenTimestamps calendars (Bitcoin). */
async function stampUnsubmitted(): Promise<void> {
  const pending = await db
    .select()
    .from(checkpointsTable)
    .where(eq(checkpointsTable.otsStatus, "unsubmitted"))
    .orderBy(asc(checkpointsTable.id))
    .limit(20);
  for (const cp of pending) {
    const stamped = await stampDigest(cp.root, config.otsCalendars);
    if (!stamped) {
      logger.warn(
        { checkpoint: cp.id },
        "Too few OpenTimestamps calendars answered; will retry",
      );
      continue;
    }
    await db
      .update(checkpointsTable)
      .set({ otsStatus: "pending", otsProof: stamped.proof })
      .where(
        and(
          eq(checkpointsTable.id, cp.id),
          eq(checkpointsTable.otsStatus, "unsubmitted"),
        ),
      );
    logger.info(
      { checkpoint: cp.id, calendars: stamped.calendars.length },
      "Checkpoint stamped",
    );
  }
}

/** Bitcoin confirmation takes a few hours; keep asking calendars until it lands. */
async function upgradePending(): Promise<void> {
  const pending = await db
    .select()
    .from(checkpointsTable)
    .where(eq(checkpointsTable.otsStatus, "pending"))
    .orderBy(asc(checkpointsTable.id))
    .limit(50);
  for (const cp of pending) {
    if (!cp.otsProof) continue;
    const upgraded = await upgradeProof(cp.otsProof);
    if (!upgraded) continue;
    const heights = summarizeOtsFile(upgraded).bitcoinHeights;
    await db
      .update(checkpointsTable)
      .set({
        otsProof: upgraded,
        otsStatus: heights.length ? "confirmed" : "pending",
        otsBitcoinHeight: heights.length ? Math.min(...heights) : null,
      })
      .where(eq(checkpointsTable.id, cp.id));
    logger.info(
      { checkpoint: cp.id, heights },
      "Checkpoint confirmed on Bitcoin",
    );
  }
}

export async function runAnchoring(): Promise<void> {
  await createCheckpoint();
  await Promise.all([
    anchorOnBase().catch((err) =>
      logger.error({ err }, "Base anchoring failed"),
    ),
    (async () => {
      if (config.otsCalendars.length === 0) return;
      await stampUnsubmitted();
      await upgradePending();
    })(),
  ]);
}

export async function entryProof(seq: number) {
  const [checkpoint] = await db
    .select()
    .from(checkpointsTable)
    .where(
      and(lte(checkpointsTable.fromSeq, seq), gte(checkpointsTable.toSeq, seq)),
    )
    .limit(1);
  if (!checkpoint) return null;
  const hashes = await entryHashes(checkpoint.fromSeq, checkpoint.toSeq);
  const index = seq - checkpoint.fromSeq;
  return {
    seq,
    entryHash: hashes[index]!,
    checkpoint,
    proof: merkleProof(hashes, index),
  };
}

export function serializeCheckpoint({ otsProof: _proof, ...cp }: Checkpoint) {
  return { ...cp, createdAt: cp.createdAt.toISOString() };
}
