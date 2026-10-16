import { checkpointsTable, db } from "@workspace/db";
import { RELAY_ANCHOR_ABI } from "@workspace/relay-sdk";
import { and, asc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import {
  createPublicClient,
  createWalletClient,
  defineChain,
  formatEther,
  http,
  type Chain,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base, baseSepolia } from "viem/chains";
import { config } from "./config";
import { logger } from "./logger";

// Posts checkpoint roots to the RelayAnchor contract on Base (Charter §7.1).
// Bitcoin (OpenTimestamps) is slow and free; Base is fast and costs a fraction
// of a cent per root. Either one alone pins the ledger.

const LOW_BALANCE_WEI = 200_000_000_000_000n; // 0.0002 ETH, a few hundred anchors

function chainFor(id: number, rpcUrl: string): Chain {
  if (id === base.id) return base;
  if (id === baseSepolia.id) return baseSepolia;
  return defineChain({
    id,
    name: `chain-${id}`,
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    rpcUrls: { default: { http: [rpcUrl] } },
  });
}

const clients = (() => {
  const cfg = config.base;
  if (!cfg) return null;
  const chain = chainFor(cfg.chainId, cfg.rpcUrl);
  const transport = http(cfg.rpcUrl);
  const account = privateKeyToAccount(cfg.key);
  return {
    account,
    contract: cfg.contract,
    chain,
    pub: createPublicClient({ chain, transport }),
    wallet: createWalletClient({ account, chain, transport }),
  };
})();

/** Public facts about Base anchoring, for /api/aria/stats and the site. */
export function baseAnchorInfo() {
  if (!clients) return null;
  return {
    chainId: clients.chain.id,
    contract: clients.contract,
    anchorer: clients.account.address,
  };
}

/** Records the block of roots already sent, and clears reverted sends. */
async function confirmSent(): Promise<void> {
  const c = clients!;
  const sent = await db
    .select()
    .from(checkpointsTable)
    .where(
      and(
        isNotNull(checkpointsTable.baseTxHash),
        isNull(checkpointsTable.baseBlock),
      ),
    )
    .orderBy(asc(checkpointsTable.id))
    .limit(20);
  for (const cp of sent) {
    const receipt = await c.pub
      .getTransactionReceipt({ hash: cp.baseTxHash as `0x${string}` })
      .catch(() => null);
    if (!receipt) continue;
    if (receipt.status === "success") {
      await db
        .update(checkpointsTable)
        .set({ baseBlock: Number(receipt.blockNumber) })
        .where(eq(checkpointsTable.id, cp.id));
      logger.info(
        { checkpoint: cp.id, block: Number(receipt.blockNumber) },
        "Checkpoint anchored on Base",
      );
    } else {
      await db
        .update(checkpointsTable)
        .set({ baseTxHash: null })
        .where(eq(checkpointsTable.id, cp.id));
      logger.warn(
        { checkpoint: cp.id, tx: cp.baseTxHash },
        "Base anchor transaction reverted; will retry",
      );
    }
  }
}

/** Sends roots that have not been sent yet. */
async function sendUnsent(): Promise<void> {
  const c = clients!;
  const unsent = await db
    .select()
    .from(checkpointsTable)
    .where(isNull(checkpointsTable.baseTxHash))
    .orderBy(asc(checkpointsTable.id))
    .limit(5);
  if (unsent.length === 0) return;

  const balance = await c.pub.getBalance({ address: c.account.address });
  if (balance < LOW_BALANCE_WEI) {
    logger.warn(
      { anchorer: c.account.address, balance: formatEther(balance) },
      "Base anchoring key is low on funds",
    );
  }

  for (const cp of unsent) {
    const root = `0x${cp.root}` as const;
    const anchoredAt = await c.pub.readContract({
      address: c.contract,
      abi: RELAY_ANCHOR_ABI,
      functionName: "anchoredAt",
      args: [root],
    });
    if (anchoredAt !== 0n) {
      // Sent by an earlier run that stopped before recording it.
      logger.warn(
        { checkpoint: cp.id },
        "Root already on Base but no transaction recorded; skipping",
      );
      continue;
    }
    const hash = await c.wallet.writeContract({
      address: c.contract,
      abi: RELAY_ANCHOR_ABI,
      functionName: "anchor",
      args: [root, BigInt(cp.fromSeq), BigInt(cp.toSeq)],
    });
    await db
      .update(checkpointsTable)
      .set({ baseTxHash: hash })
      .where(eq(checkpointsTable.id, cp.id));
    await c.pub.waitForTransactionReceipt({ hash, timeout: 60_000 });
  }
}

/**
 * One instance at a time: the lock is held while transactions are sent so two
 * instances never race for the same nonce or root.
 */
export async function anchorOnBase(): Promise<void> {
  if (!clients) return;
  await db.transaction(async (tx) => {
    const result = await tx.execute<{ locked: boolean }>(
      sql`select pg_try_advisory_xact_lock(7245) as locked`,
    );
    if (!result.rows[0]?.locked) return;
    await sendUnsent();
    await confirmSent();
  });
}
