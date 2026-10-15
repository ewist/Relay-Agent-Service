import {
  bigint,
  customType,
  integer,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });

// A Merkle root over a contiguous range of ledger entries, anchored externally
// so history cannot be rewritten or truncated (Charter §7.1).
export const checkpointsTable = pgTable("ledger_checkpoints", {
  id: integer("id").primaryKey(),
  fromSeq: bigint("from_seq", { mode: "number" }).notNull(),
  toSeq: bigint("to_seq", { mode: "number" }).notNull(),
  root: text("root").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  // OpenTimestamps (Bitcoin)
  otsStatus: text("ots_status", {
    enum: ["unsubmitted", "pending", "confirmed"],
  })
    .notNull()
    .default("unsubmitted"),
  otsProof: bytea("ots_proof"),
  otsBitcoinHeight: integer("ots_bitcoin_height"),
  // Base (Ethereum L2), filled in once on-chain anchoring is wired up
  baseTxHash: text("base_tx_hash"),
  baseBlock: bigint("base_block", { mode: "number" }),
});

export type Checkpoint = typeof checkpointsTable.$inferSelect;
