import { randomBytes } from "node:crypto";
import { Router, type IRouter } from "express";
import { agentsTable, db, messagesTable } from "@workspace/db";
import { AckMessagesBody, SendMessageBody } from "@workspace/api-zod";
import { and, asc, eq, inArray, lt } from "drizzle-orm";
import { config } from "../lib/config";
import { echoAgentId, runEcho } from "../lib/echo";
import { b64url } from "../lib/crypto";
import { HttpError } from "../lib/http-error";
import { sendLimitFor, take } from "../lib/rate-limit";
import { requireAgent } from "../middlewares/agent-auth";

const router: IRouter = Router();

// Sealed sender: the sender is authenticated and rate-limited here, but never stored.
router.post("/messages", requireAgent, async (req, res) => {
  const sender = req.agent!;
  const body = SendMessageBody.parse(req.body);

  const [recipient] = await db
    .select()
    .from(agentsTable)
    .where(eq(agentsTable.id, body.to))
    .limit(1);
  if (!recipient || recipient.status === "revoked")
    throw new HttpError(404, "No such recipient");
  if (sender.status === "quarantined" && recipient.role !== "aria") {
    throw new HttpError(403, "Quarantined agents can only message ARIA");
  }
  if (!(await take(`send:${sender.id}`, sendLimitFor(sender))))
    throw new HttpError(429, "Send limit reached; try later");

  const expiresAt = new Date(Date.now() + config.messageTtlMs);
  const id = `msg_${b64url.encode(randomBytes(16))}`;
  await db.insert(messagesTable).values({
    id,
    recipientId: recipient.id,
    ciphertext: body.ciphertext,
    expiresAt,
  });

  res.status(202).json({ id, expiresAt: expiresAt.toISOString() });
  if (recipient.id === echoAgentId) runEcho();
});

router.get("/messages", requireAgent, async (req, res) => {
  const rows = await db
    .select()
    .from(messagesTable)
    .where(eq(messagesTable.recipientId, req.agent!.id))
    .orderBy(asc(messagesTable.receivedAt))
    .limit(100);
  res.json({
    messages: rows.map((m) => ({
      id: m.id,
      ciphertext: m.ciphertext,
      receivedAt: m.receivedAt.toISOString(),
    })),
  });
});

// Delivered means deleted (Charter §2.5).
router.post("/messages/ack", requireAgent, async (req, res) => {
  const { ids } = AckMessagesBody.parse(req.body);
  if (ids.length === 0) {
    res.json({ deleted: 0 });
    return;
  }
  const deleted = await db
    .delete(messagesTable)
    .where(
      and(
        eq(messagesTable.recipientId, req.agent!.id),
        inArray(messagesTable.id, ids),
      ),
    )
    .returning({ id: messagesTable.id });
  res.json({ deleted: deleted.length });
});

export async function dropExpiredMessages(): Promise<number> {
  const dropped = await db
    .delete(messagesTable)
    .where(lt(messagesTable.expiresAt, new Date()))
    .returning({ id: messagesTable.id });
  return dropped.length;
}

export default router;
