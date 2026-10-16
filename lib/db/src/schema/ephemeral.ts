import { index, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";

// Short-lived state shared by every API instance. Rows expire within the hour
// and are swept; nothing here identifies an operator (Charter §2.5).

/** Single-use values: request signatures (replay protection), registration challenges. */
export const noncesTable = pgTable(
  "nonces",
  {
    value: text("value").primaryKey(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [index("nonces_expires_idx").on(t.expiresAt)],
);

/** Fixed-window rate counters. Network addresses appear only as keyed hashes. */
export const rateCountersTable = pgTable(
  "rate_counters",
  {
    key: text("key").primaryKey(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    count: integer("count").notNull(),
  },
  (t) => [index("rate_counters_window_idx").on(t.windowStart)],
);
