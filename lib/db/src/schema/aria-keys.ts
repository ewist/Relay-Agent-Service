import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

// ARIA's key chain (Charter §6). certifiedBy is "root" or the kid of the
// ARIA key that signed a rotation.
export const ariaKeysTable = pgTable("aria_keys", {
  kid: text("kid").primaryKey(),
  publicKey: text("public_key").notNull().unique(),
  certifiedBy: text("certified_by").notNull(),
  certifiedAt: timestamp("certified_at", { withTimezone: true }).notNull(),
  effectiveAt: timestamp("effective_at", { withTimezone: true }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
});

export type AriaKey = typeof ariaKeysTable.$inferSelect;
