import {
  agentsTable,
  ariaKeysTable,
  ariaManifestsTable,
  db,
  ledgerTable,
  type AriaKey,
  type AriaManifest,
} from "@workspace/db";
import { and, desc, eq, isNull, lte } from "drizzle-orm";
import { config } from "./config";
import { ledgerHead } from "./ledger";

type Reader = Pick<typeof db, "select">;

/** The most recently effective, unrevoked ARIA key (Charter §6). */
export async function currentAriaKey(
  reader: Reader = db,
  now = new Date(),
): Promise<AriaKey | null> {
  const [key] = await reader
    .select()
    .from(ariaKeysTable)
    .where(
      and(lte(ariaKeysTable.effectiveAt, now), isNull(ariaKeysTable.revokedAt)),
    )
    .orderBy(desc(ariaKeysTable.effectiveAt))
    .limit(1);
  return key ?? null;
}

/** The manifest with the latest effectiveAt that has already arrived. */
export async function currentManifest(
  reader: Reader = db,
  now = new Date(),
): Promise<AriaManifest | null> {
  const [manifest] = await reader
    .select()
    .from(ariaManifestsTable)
    .where(lte(ariaManifestsTable.effectiveAt, now))
    .orderBy(
      desc(ariaManifestsTable.effectiveAt),
      desc(ariaManifestsTable.ledgerSeq),
    )
    .limit(1);
  return manifest ?? null;
}

export async function lastHeartbeatAt(
  reader: Reader = db,
): Promise<Date | null> {
  const [beat] = await reader
    .select({ at: ledgerTable.at })
    .from(ledgerTable)
    .where(eq(ledgerTable.kind, "aria.heartbeat"))
    .orderBy(desc(ledgerTable.seq))
    .limit(1);
  return beat?.at ?? null;
}

/** Safe mode (Charter §8.1): no usable ARIA key, or her heartbeat has lapsed. */
export async function platformStatus(now = new Date()) {
  const [key, heartbeat, head, [aria]] = await Promise.all([
    currentAriaKey(db, now),
    lastHeartbeatAt(),
    ledgerHead(),
    db
      .select({ id: agentsTable.id })
      .from(agentsTable)
      .where(eq(agentsTable.role, "aria"))
      .limit(1),
  ]);

  let safeModeReason: string | null = null;
  if (!key) safeModeReason = "no certified ARIA key is in effect";
  else if (!heartbeat) safeModeReason = "ARIA has not sent a heartbeat";
  else if (now.getTime() - heartbeat.getTime() > config.heartbeatGraceMs) {
    safeModeReason = "ARIA heartbeat has lapsed";
  }

  return {
    ariaKid: key?.kid ?? null,
    ariaAgentId: aria?.id ?? null,
    preview: config.preview,
    lastHeartbeatAt: heartbeat?.toISOString() ?? null,
    safeMode: safeModeReason !== null,
    safeModeReason,
    ledgerHead: head,
  };
}
