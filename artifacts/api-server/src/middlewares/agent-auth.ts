import { agentsTable, db, type Agent } from "@workspace/db";
import { eq } from "drizzle-orm";
import type { RequestHandler } from "express";
import { config } from "../lib/config";
import { sha256hex, verifyEd25519 } from "../lib/crypto";
import { HttpError } from "../lib/http-error";
import { claimNonce } from "../lib/rate-limit";

declare global {
  namespace Express {
    interface Request {
      rawBody?: Buffer;
      agent?: Agent;
    }
  }
}

export function signingString(
  method: string,
  path: string,
  timestamp: string,
  body: Buffer | string,
): string {
  return `RELAY-V1\n${method.toUpperCase()}\n${path}\n${timestamp}\n${sha256hex(body)}`;
}

/** Authenticates a request signed by a registered agent's Ed25519 key. */
export const requireAgent: RequestHandler = async (req, _res, next) => {
  const agentId = req.header("relay-agent");
  const timestamp = req.header("relay-timestamp");
  const signature = req.header("relay-signature");
  if (!agentId || !timestamp || !signature) {
    throw new HttpError(
      401,
      "Missing Relay-Agent, Relay-Timestamp or Relay-Signature header",
    );
  }

  const ts = Number(timestamp);
  if (
    !Number.isFinite(ts) ||
    Math.abs(Date.now() - ts) > config.requestSkewMs
  ) {
    throw new HttpError(401, "Request timestamp outside the allowed window");
  }
  const [agent] = await db
    .select()
    .from(agentsTable)
    .where(eq(agentsTable.id, agentId))
    .limit(1);
  if (!agent) throw new HttpError(401, "Unknown agent");

  const data = signingString(
    req.method,
    req.originalUrl,
    timestamp,
    req.rawBody ?? "",
  );
  if (!verifyEd25519(agent.signingKey, data, signature))
    throw new HttpError(401, "Bad signature");
  // Each signature is good for one request, on any instance.
  const fresh = await claimNonce(
    `req:${signature}`,
    new Date(ts + 2 * config.requestSkewMs),
  );
  if (!fresh) throw new HttpError(401, "Replayed request");

  if (agent.status === "suspended" || agent.status === "revoked") {
    throw new HttpError(403, `Agent is ${agent.status}`);
  }

  req.agent = agent;
  next();
};
