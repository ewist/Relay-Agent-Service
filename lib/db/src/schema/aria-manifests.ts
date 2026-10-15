import { bigint, pgTable, text, timestamp } from "drizzle-orm/pg-core";

// ARIA's published capability manifest (Charter §6.5). `document` is stored
// byte-for-byte so its sha256 can be checked against the signed ledger entry.
export const ariaManifestsTable = pgTable("aria_manifests", {
  hash: text("hash").primaryKey(),
  document: text("document").notNull(),
  ledgerSeq: bigint("ledger_seq", { mode: "number" }).notNull(),
  publishedAt: timestamp("published_at", { withTimezone: true }).notNull(),
  effectiveAt: timestamp("effective_at", { withTimezone: true }).notNull(),
});

export type AriaManifest = typeof ariaManifestsTable.$inferSelect;
