import { createHmac } from "node:crypto";
import { db, noncesTable, rateCountersTable } from "@workspace/db";
import { lt, sql } from "drizzle-orm";
import { config } from "./config";

// Shared across every API instance via Postgres, so autoscaling cannot be used
// to multiply limits or replay a signed request on another instance.

const HOUR = 60 * 60 * 1000;

/** Counts one call against `key`; returns true while under `limit` for the window. */
export async function take(
  key: string,
  limit: number,
  windowMs = HOUR,
): Promise<boolean> {
  const windowSeconds = windowMs / 1000;
  const result = await db.execute<{ count: number }>(sql`
    insert into ${rateCountersTable} (key, window_start, count)
    values (${key}, now(), 1)
    on conflict (key) do update set
      count = case
        when ${rateCountersTable.windowStart} < now() - make_interval(secs => ${windowSeconds})
        then 1 else ${rateCountersTable.count} + 1 end,
      window_start = case
        when ${rateCountersTable.windowStart} < now() - make_interval(secs => ${windowSeconds})
        then now() else ${rateCountersTable.windowStart} end
    returning count
  `);
  return Number(result.rows[0]!.count) <= limit;
}

/** Records a single-use value. Returns false if it was already used. */
export async function claimNonce(
  value: string,
  expiresAt: Date,
): Promise<boolean> {
  const inserted = await db
    .insert(noncesTable)
    .values({ value, expiresAt })
    .onConflictDoNothing()
    .returning({ value: noncesTable.value });
  return inserted.length === 1;
}

/**
 * A network address as a rate-limit key: keyed with the server secret so the
 * stored value cannot be reversed, and deleted when its window closes.
 */
export function addressKey(scope: string, ip: string | undefined): string {
  const digest = createHmac("sha256", config.serverSecret)
    .update(`${scope}:${ip ?? "unknown"}`)
    .digest("base64url");
  return `${scope}:${digest}`;
}

export async function sweepEphemeral(windowMs = HOUR): Promise<void> {
  await db.delete(noncesTable).where(lt(noncesTable.expiresAt, new Date()));
  await db
    .delete(rateCountersTable)
    .where(lt(rateCountersTable.windowStart, new Date(Date.now() - windowMs)));
}

/** Hourly send allowance. New keys earn more room with time in good standing (Charter §11.2). */
export function sendLimitFor(agent: {
  status: string;
  createdAt: Date;
}): number {
  if (agent.status === "throttled") return 10;
  const ageMs = Date.now() - agent.createdAt.getTime();
  if (ageMs < 24 * HOUR) return 60;
  if (ageMs < 7 * 24 * HOUR) return 600;
  return 6000;
}
