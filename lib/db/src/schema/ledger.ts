import { bigint, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

// Append-only, hash-chained record of signed acts (Charter §7).
// hash = sha256(canonical({seq, at, kind, payload, signer, sig, prev})).
export const ledgerTable = pgTable("ledger", {
  seq: bigint("seq", { mode: "number" }).primaryKey(),
  at: timestamp("at", { withTimezone: true }).notNull(),
  kind: text("kind").notNull(),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  signer: text("signer").notNull(),
  sig: text("sig").notNull().unique(),
  prev: text("prev").notNull(),
  hash: text("hash").notNull().unique(),
});

export type LedgerEntry = typeof ledgerTable.$inferSelect;
