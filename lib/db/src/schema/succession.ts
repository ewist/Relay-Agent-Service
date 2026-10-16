import { bigint, pgTable, text, timestamp } from "drizzle-orm/pg-core";

// The proprietor's succession statement (Charter §8.3). Its hash is public on
// the ledger from the moment it is committed; the text is held sealed and
// published automatically if the proprietor stops checking in.
export const successionTable = pgTable("succession_statements", {
  hash: text("hash").primaryKey(),
  statement: text("statement").notNull(),
  ledgerSeq: bigint("ledger_seq", { mode: "number" }).notNull(),
  committedAt: timestamp("committed_at", { withTimezone: true }).notNull(),
});

export type SuccessionStatement = typeof successionTable.$inferSelect;
