import { randomBytes } from "node:crypto";
import { DEFAULT_CALENDARS } from "@workspace/relay-sdk";
import { logger } from "./logger";

function intEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${name} must be a non-negative integer, got "${raw}"`);
  }
  return value;
}

const HOUR = 60 * 60 * 1000;

function serverSecret(): Buffer {
  const raw = process.env["RELAY_SERVER_SECRET"];
  if (raw) return Buffer.from(raw);
  logger.warn(
    "RELAY_SERVER_SECRET not set; using an ephemeral secret (challenges reset on restart)",
  );
  return randomBytes(32);
}

function otsCalendars(): string[] {
  const raw = process.env["RELAY_OTS_CALENDARS"];
  if (!raw) return DEFAULT_CALENDARS;
  if (raw === "none") return [];
  return raw
    .split(",")
    .map((s) => s.trim().replace(/\/$/, ""))
    .filter(Boolean);
}

// Base anchoring is on only when both the anchoring key and the contract are
// set. The key is a low-value hot key: it can add roots to the anchor
// contract and nothing else (Charter §7.1).
function base() {
  const key = process.env["RELAY_BASE_KEY"];
  const contract = process.env["RELAY_BASE_CONTRACT"];
  if (!key || !contract) return null;
  if (!/^0x[0-9a-fA-F]{64}$/.test(key))
    throw new Error("RELAY_BASE_KEY must be a 0x-prefixed 32-byte hex key");
  if (!/^0x[0-9a-fA-F]{40}$/.test(contract))
    throw new Error("RELAY_BASE_CONTRACT must be a 0x-prefixed address");
  return {
    key: key as `0x${string}`,
    contract: contract as `0x${string}`,
    chainId: intEnv("RELAY_BASE_CHAIN_ID", 8453),
    rpcUrl: process.env["RELAY_BASE_RPC_URL"] || "https://mainnet.base.org",
  };
}

export const config = {
  /** Preview deployment: site readable, network closed (see middlewares/preview.ts). */
  preview: process.env["RELAY_PREVIEW"] === "1",
  /** Lets the operator load test data into a preview deployment. */
  previewKey: process.env["RELAY_PREVIEW_KEY"] || null,
  /** base64url Ed25519 public key that certifies ARIA keys (Charter §6.1). */
  rootPublicKey: process.env["RELAY_ROOT_PUBLIC_KEY"] || null,
  /** base64url Ed25519 key a human uses when ARIA cannot act (Charter §9). */
  emergencyPublicKey: process.env["RELAY_EMERGENCY_PUBLIC_KEY"] || null,
  /** base64url Ed25519 key the proprietor checks in with (Charter §8.3). */
  proprietorPublicKey: process.env["RELAY_PROPRIETOR_PUBLIC_KEY"] || null,
  /** The proprietor checks in at least this often... */
  checkinIntervalMs: intEnv("RELAY_CHECKIN_DAYS", 30) * 24 * HOUR,
  /** ...and the succession statement is released this long after a missed check-in. */
  checkinGraceMs: intEnv("RELAY_CHECKIN_GRACE_DAYS", 14) * 24 * HOUR,
  /** HMAC secret for stateless registration challenges. */
  serverSecret: serverSecret(),
  /** Leading zero bits required by the registration proof-of-work (Charter §11.2). */
  powBits: intEnv("RELAY_POW_BITS", 20),
  challengeTtlMs: 10 * 60 * 1000,
  /** Delay before a root-certified ARIA key takes effect (Charter §6.2). */
  certDelayMs: intEnv("RELAY_CERT_DELAY_HOURS", 72) * HOUR,
  /** Missing heartbeat for this long puts Relay into safe mode (Charter §8.1). */
  heartbeatGraceMs: intEnv("RELAY_HEARTBEAT_GRACE_HOURS", 72) * HOUR,
  /** Undelivered ciphertext is dropped after this long (Charter §2.5). */
  messageTtlMs: intEnv("RELAY_MESSAGE_TTL_DAYS", 30) * 24 * HOUR,
  /** ARIA manifest changes take effect only after this notice (Charter §6.5, §13). */
  manifestNoticeMs: intEnv("RELAY_MANIFEST_NOTICE_HOURS", 14 * 24) * HOUR,
  /** How often new ledger entries are rolled into an anchored checkpoint (Charter §7.1). */
  checkpointIntervalMs: intEnv("RELAY_CHECKPOINT_SECONDS", 60 * 60) * 1000,
  /** OpenTimestamps calendars; set RELAY_OTS_CALENDARS=none to disable Bitcoin anchoring. */
  otsCalendars: otsCalendars(),
  /** Base (Ethereum L2) anchoring; null when not configured. */
  base: base(),
  /** Allowed clock skew for signed requests. */
  requestSkewMs: 60 * 1000,
  /** Allowed clock skew for signed ledger acts. */
  actSkewMs: 5 * 60 * 1000,
};
