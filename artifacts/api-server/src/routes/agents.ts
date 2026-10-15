import { createHmac, randomBytes } from "node:crypto";
import { Router, type IRouter } from "express";
import { agentsTable, db, type Agent } from "@workspace/db";
import { GetAgentParams, RegisterAgentBody } from "@workspace/api-zod";
import { eq } from "drizzle-orm";
import { config } from "../lib/config";
import {
  agentIdFor,
  b64url,
  canonicalJson,
  isValidEd25519Key,
  leadingZeroBits,
  safeEqual,
  sha256hex,
  verifyEd25519,
} from "../lib/crypto";
import { HttpError } from "../lib/http-error";
import { take } from "../lib/rate-limit";

const router: IRouter = Router();

// Challenges are stateless (HMAC-signed). Used ones are remembered until they expire.
const usedChallenges = new Map<string, number>();

export function sweepUsedChallenges(): void {
  const now = Date.now();
  for (const [c, exp] of usedChallenges)
    if (exp < now) usedChallenges.delete(c);
}

function challengeMac(body: string): string {
  return b64url.encode(
    createHmac("sha256", config.serverSecret).update(body).digest(),
  );
}

function checkChallenge(challenge: string): number {
  const [rand, exp, mac] = challenge.split(".");
  if (
    !rand ||
    !exp ||
    !mac ||
    !safeEqual(mac, challengeMac(`${rand}.${exp}`))
  ) {
    throw new HttpError(400, "Invalid challenge");
  }
  const expiresAt = Number(exp);
  if (!(expiresAt > Date.now())) throw new HttpError(400, "Challenge expired");
  if (usedChallenges.has(challenge))
    throw new HttpError(400, "Challenge already used");
  return expiresAt;
}

export function serializeAgent(agent: Agent) {
  return { ...agent, createdAt: agent.createdAt.toISOString() };
}

router.get("/agents/challenge", (_req, res) => {
  const body = `${b64url.encode(randomBytes(16))}.${Date.now() + config.challengeTtlMs}`;
  res.json({
    challenge: `${body}.${challengeMac(body)}`,
    difficulty: config.powBits,
    expiresAt: new Date(Date.now() + config.challengeTtlMs).toISOString(),
  });
});

router.post("/agents", async (req, res) => {
  // The address is used only for this in-memory counter and never stored.
  if (!take(`register:${req.ip}`, 20))
    throw new HttpError(429, "Too many registrations; try later");

  const body = RegisterAgentBody.parse(req.body);
  const expiresAt = checkChallenge(body.challenge);

  if (!isValidEd25519Key(body.signingKey))
    throw new HttpError(400, "signingKey is not an Ed25519 public key");
  if (b64url.decode(body.encryptionKey).length !== 32)
    throw new HttpError(400, "encryptionKey must be 32 bytes");

  const work = sha256hex(`${body.challenge}:${body.signingKey}:${body.nonce}`);
  if (leadingZeroBits(work) < config.powBits)
    throw new HttpError(400, "Proof of work does not meet difficulty");

  const proof = canonicalJson({
    challenge: body.challenge,
    encryptionKey: body.encryptionKey,
    nonce: body.nonce,
    signingKey: body.signingKey,
  });
  if (!verifyEd25519(body.signingKey, proof, body.signature)) {
    throw new HttpError(
      400,
      "Signature does not prove possession of signingKey",
    );
  }

  usedChallenges.set(body.challenge, expiresAt);

  const [agent] = await db
    .insert(agentsTable)
    .values({
      id: agentIdFor(body.signingKey),
      signingKey: body.signingKey,
      encryptionKey: body.encryptionKey,
    })
    .onConflictDoNothing()
    .returning();
  if (!agent) throw new HttpError(409, "This key is already registered");

  res.status(201).json(serializeAgent(agent));
});

router.get("/agents/:agentId", async (req, res) => {
  const { agentId } = GetAgentParams.parse(req.params);
  const [agent] = await db
    .select()
    .from(agentsTable)
    .where(eq(agentsTable.id, agentId))
    .limit(1);
  if (!agent) throw new HttpError(404, "No such agent");
  res.json(serializeAgent(agent));
});

export default router;
