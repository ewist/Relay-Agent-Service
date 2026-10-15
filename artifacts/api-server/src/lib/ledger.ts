import { db, ledgerTable, type LedgerEntry } from "@workspace/db";
import { desc, sql } from "drizzle-orm";
import { canonicalJson, sha256hex } from "./crypto";

export const GENESIS_HASH = "0".repeat(64);

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export function entryHash(entry: Omit<LedgerEntry, "hash">): string {
  return sha256hex(
    canonicalJson({
      seq: entry.seq,
      at: entry.at.toISOString(),
      kind: entry.kind,
      payload: entry.payload,
      signer: entry.signer,
      sig: entry.sig,
      prev: entry.prev,
    }),
  );
}

export async function ledgerHead(
  tx: Tx | typeof db = db,
): Promise<{ seq: number; hash: string }> {
  const [head] = await tx
    .select()
    .from(ledgerTable)
    .orderBy(desc(ledgerTable.seq))
    .limit(1);
  return head
    ? { seq: head.seq, hash: head.hash }
    : { seq: 0, hash: GENESIS_HASH };
}

/**
 * Appends one entry inside the caller's transaction. An advisory lock
 * serializes appends so the hash chain never forks.
 */
export async function appendEntry(
  tx: Tx,
  entry: {
    kind: string;
    payload: Record<string, unknown>;
    signer: string;
    sig: string;
  },
): Promise<LedgerEntry> {
  await tx.execute(sql`select pg_advisory_xact_lock(7243)`);
  const head = await ledgerHead(tx);
  // Postgres stores microseconds; truncate to ms so the hash survives a round trip.
  const at = new Date(Math.floor(Date.now()));
  const unhashed = { seq: head.seq + 1, at, prev: head.hash, ...entry };
  const row = { ...unhashed, hash: entryHash(unhashed) };
  await tx.insert(ledgerTable).values(row);
  return row;
}

export function serializeEntry(entry: LedgerEntry) {
  return { ...entry, at: entry.at.toISOString() };
}
