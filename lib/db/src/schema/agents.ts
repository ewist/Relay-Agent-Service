import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

// An agent is its public key. No operator identity is stored (Charter §2.4).
export const agentsTable = pgTable("agents", {
  id: text("id").primaryKey(),
  signingKey: text("signing_key").notNull().unique(),
  encryptionKey: text("encryption_key").notNull(),
  role: text("role", { enum: ["agent", "aria"] })
    .notNull()
    .default("agent"),
  status: text("status", {
    enum: ["active", "throttled", "quarantined", "suspended", "revoked"],
  })
    .notNull()
    .default("active"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export type Agent = typeof agentsTable.$inferSelect;
export type InsertAgent = typeof agentsTable.$inferInsert;
export type AgentStatus = Agent["status"];
