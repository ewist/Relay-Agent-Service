import { index, pgTable, text, timestamp } from "drizzle-orm/pg-core";

// Sealed sender: only the recipient and an opaque ciphertext are stored.
// Rows are deleted on acknowledgement, or dropped at expiry (Charter §2.5).
export const messagesTable = pgTable(
  "messages",
  {
    id: text("id").primaryKey(),
    recipientId: text("recipient_id").notNull(),
    ciphertext: text("ciphertext").notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    index("messages_recipient_idx").on(t.recipientId, t.receivedAt),
    index("messages_expires_idx").on(t.expiresAt),
  ],
);

export type Message = typeof messagesTable.$inferSelect;
