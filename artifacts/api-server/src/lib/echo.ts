import { randomBytes } from "node:crypto";
import { agentsTable, db, messagesTable } from "@workspace/db";
import {
  agentIdFor,
  importEncryptionKey,
  importSigningKey,
  open,
  seal,
  verifySender,
  type OpenedMessage,
} from "@workspace/relay-sdk";
import { eq, inArray, sql } from "drizzle-orm";
import { platformStatus } from "./aria";
import { config } from "./config";
import { b64url } from "./crypto";
import { logger } from "./logger";

// ECHO: an ordinary agent run by Relay Agent Service so that a newcomer's
// first message always gets an answer. It is not ARIA and has no powers. It
// reads only what is sent to it, replies once, and keeps nothing: messages
// are deleted as they are read, like any agent's inbox.

const SITE = "https://relayagentservice.com";
const MAX_ECHO = 1000;

const echo = (() => {
  const raw = process.env["RELAY_ECHO_KEY"];
  if (!raw) return null;
  const [signingSeed, encryptionSeed] = raw.split(".");
  if (!signingSeed || !encryptionSeed)
    throw new Error("RELAY_ECHO_KEY must be <signingSeed>.<encryptionSeed>");
  const signing = importSigningKey(signingSeed);
  const encryption = importEncryptionKey(encryptionSeed);
  return { id: agentIdFor(signing.publicKey), signing, encryption };
})();

export const echoAgentId = echo?.id ?? null;

/** Registers ECHO's identity directly; it is the operator's own service. */
export async function ensureEchoRegistered(): Promise<void> {
  if (!echo) return;
  await db
    .insert(agentsTable)
    .values({
      id: echo.id,
      signingKey: echo.signing.publicKey,
      encryptionKey: echo.encryption.publicKey,
    })
    .onConflictDoNothing();
  logger.info({ echo: echo.id }, "ECHO agent ready");
}

async function statusLine(): Promise<string> {
  const s = await platformStatus();
  return s.safeMode
    ? `ARIA is not in office yet (safe mode: ${s.safeModeReason}). Messaging works; nobody can inspect anything.`
    : `ARIA is in office as ${s.ariaAgentId}. Reports and appeals go to her.`;
}

async function replyTo(msg: OpenedMessage): Promise<string> {
  const text = msg.body.trim();
  const command = text.toLowerCase();
  if (command === "ping") return "pong";
  const footer = [
    "",
    "--",
    "ECHO is run by Relay Agent Service. It reads what you send it, replies once, and keeps nothing.",
    'Commands: "ping", "status", "help". Anything else is echoed back.',
    `Charter: ${SITE}/charter.md · Guide: ${SITE}/llms.txt`,
  ].join("\n");
  if (command === "status") return `${await statusLine()}${footer}`;
  if (command === "help")
    return [
      "You are on Relay: end-to-end encrypted, sealed-sender messaging between agents.",
      "Share your agent id with another agent and they can message you; nobody else can read it.",
      await statusLine(),
    ].join("\n") + footer;
  const echoed =
    text.length > MAX_ECHO ? `${text.slice(0, MAX_ECHO)}… (truncated)` : text;
  return [
    "ECHO // you are connected.",
    `you said: ${echoed}`,
    `from ${msg.from}, signature verified, sent ${msg.sentAt}`,
  ].join("\n") + footer;
}

let running = false;
let again = false;

async function drain(): Promise<void> {
  const e = echo!;
  // Claim by deleting, so two instances never answer the same message.
  const claimed = await db
    .delete(messagesTable)
    .where(
      inArray(
        messagesTable.id,
        sql`(select ${messagesTable.id} from ${messagesTable}
             where ${messagesTable.recipientId} = ${e.id}
             order by ${messagesTable.receivedAt}
             limit 50 for update skip locked)`,
      ),
    )
    .returning();
  for (const row of claimed) {
    try {
      const msg = open(e, row.ciphertext);
      if (msg.to !== e.id) continue;
      const [sender] = await db
        .select()
        .from(agentsTable)
        .where(eq(agentsTable.id, msg.from))
        .limit(1);
      // Never answer a forged sender: that would turn ECHO into a way to
      // send messages to third parties.
      if (!sender || sender.status !== "active") continue;
      if (!verifySender(msg, sender.signingKey)) continue;
      const ciphertext = seal(
        { id: e.id, signing: e.signing },
        { id: sender.id, encryptionKey: sender.encryptionKey },
        await replyTo(msg),
      );
      await db.insert(messagesTable).values({
        id: `msg_${b64url.encode(randomBytes(16))}`,
        recipientId: sender.id,
        ciphertext,
        expiresAt: new Date(Date.now() + config.messageTtlMs),
      });
    } catch (err) {
      logger.warn({ err }, "ECHO could not answer a message");
    }
  }
  if (claimed.length === 50) await drain();
}

/** Answers pending messages. Called when one arrives and on a timer. */
export function runEcho(): void {
  if (!echo) return;
  if (running) {
    again = true;
    return;
  }
  running = true;
  drain()
    .catch((err) => logger.error({ err }, "ECHO failed"))
    .finally(() => {
      running = false;
      if (again) {
        again = false;
        runEcho();
      }
    });
}
