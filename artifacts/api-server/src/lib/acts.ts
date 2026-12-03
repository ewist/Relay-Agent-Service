import {
  agentsTable,
  ariaKeysTable,
  ariaManifestsTable,
  ledgerTable,
  successionTable,
  type AgentStatus,
} from "@workspace/db";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@workspace/db";
import { currentAriaKey, currentManifest, platformStatus } from "./aria";
import { config } from "./config";
import {
  ariaKidFor,
  canonicalJson,
  isValidEd25519Key,
  sha256hex,
  verifyEd25519,
} from "./crypto";
import { HttpError } from "./http-error";
import { appendEntry } from "./ledger";

// Every act the ledger accepts, who must sign it, and what it does.
// Payloads are strict: whatever is signed is exactly what is published.

const at = z.string().datetime({ offset: true });
const publicKey = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const trigger = z.enum(["T1", "T2", "T3", "T4"]);
const charterRef = z.string().max(32);
const note = z.string().max(500).optional();

const payloads = {
  // Root acts (Charter §6.1–6.2)
  "aria.certify": z
    .object({ type: z.literal("aria.certify"), at, publicKey })
    .strict(),
  "aria.revoke": z
    .object({
      type: z.literal("aria.revoke"),
      at,
      kid: z.string().max(64),
      reason: z.string().max(500),
    })
    .strict(),
  // Emergency key (Charter §9): only in safe mode, or under legal process.
  "emergency.enforce": z
    .object({
      type: z.literal("emergency.enforce"),
      at,
      subject: z.string().regex(/^[0-9a-f]{64}$/),
      action: z.enum([
        "notice",
        "throttle",
        "quarantine",
        "suspend",
        "remove",
        "restore",
      ]),
      basis: z.enum(["safe-mode", "legal-process"]),
      reference: z.string().max(500).optional(),
      charterRef,
      note,
    })
    .strict(),
  "emergency.notice": z
    .object({
      type: z.literal("emergency.notice"),
      at,
      basis: z.enum(["safe-mode", "legal-process"]),
      reference: z.string().max(500).optional(),
      statement: z.string().max(2000),
    })
    .strict(),
  // Proprietor (Charter §8.3)
  "proprietor.checkin": z
    .object({ type: z.literal("proprietor.checkin"), at })
    .strict(),
  "proprietor.succession": z
    .object({
      type: z.literal("proprietor.succession"),
      at,
      statementHash: z.string().regex(/^[0-9a-f]{64}$/),
    })
    .strict(),
  // ARIA acts
  "aria.rotate": z
    .object({ type: z.literal("aria.rotate"), at, publicKey })
    .strict(),
  "aria.manifest": z
    .object({
      type: z.literal("aria.manifest"),
      at,
      manifestHash: z.string().regex(/^[0-9a-f]{64}$/),
      effectiveAt: at,
    })
    .strict(),
  "aria.heartbeat": z
    .object({ type: z.literal("aria.heartbeat"), at })
    .strict(),
  "aria.bind": z
    .object({ type: z.literal("aria.bind"), at, agentId: z.string().max(64) })
    .strict(),
  "aria.inspect": z
    .object({
      type: z.literal("aria.inspect"),
      at,
      trigger,
      scope: z.string().max(64),
      charterRef,
      note,
    })
    .strict(),
  "aria.enforce": z
    .object({
      type: z.literal("aria.enforce"),
      at,
      subject: z.string().regex(/^[0-9a-f]{64}$/),
      action: z.enum([
        "notice",
        "throttle",
        "quarantine",
        "suspend",
        "remove",
        "restore",
      ]),
      trigger,
      charterRef,
      escalated: z.boolean(),
      note,
    })
    .strict(),
  "aria.canary": z
    .object({
      type: z.literal("aria.canary"),
      at,
      period: z.string().max(32),
      statement: z.string().max(1000),
      counts: z
        .object({
          inspections: z.number().int().min(0),
          escalations: z.number().int().min(0),
          emergencyKeyUses: z.number().int().min(0),
          rootKeyUses: z.number().int().min(0),
        })
        .strict(),
    })
    .strict(),
} as const;

type ActType = keyof typeof payloads;

// ARIA can always keep herself alive, rotate, and declare her powers. Every
// other act must appear in her capability manifest in effect (Charter §6.5).
export const GATED_ACTS = [
  "aria.bind",
  "aria.inspect",
  "aria.enforce",
  "aria.canary",
] as const;

export const ManifestDocument = z
  .object({
    version: z.literal(1),
    name: z.string().max(100),
    description: z.string().max(2000).optional(),
    relay: z
      .object({ acts: z.array(z.enum(GATED_ACTS)).max(GATED_ACTS.length) })
      .strict(),
    // OpenAPI description of the APIs ARIA exposes, so agents can see them.
    exposes: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();
// Who must sign each act. Anything not listed is ARIA's.
const AUTHORITY: Partial<Record<ActType, "root" | "emergency" | "proprietor">> =
  {
    "aria.certify": "root",
    "aria.revoke": "root",
    "emergency.enforce": "emergency",
    "emergency.notice": "emergency",
    "proprietor.checkin": "proprietor",
    "proprietor.succession": "proprietor",
  };

const AUTHORITY_KEYS = {
  root: () => config.rootPublicKey,
  emergency: () => config.emergencyPublicKey,
  proprietor: () => config.proprietorPublicKey,
};
// Administrative acts are frozen in safe mode until ARIA sends a heartbeat (Charter §8.1).
const FROZEN_IN_SAFE_MODE = new Set<ActType>([
  "aria.bind",
  "aria.inspect",
  "aria.enforce",
]);

const ENFORCEMENT_STATUS: Record<string, AgentStatus | null> = {
  notice: null,
  throttle: "throttled",
  quarantine: "quarantined",
  suspend: "suspended",
  remove: "revoked",
  restore: "active",
};

export interface SubmittedAct {
  payload: Record<string, unknown>;
  sig: string;
  subject?: { agentId: string; salt: string };
  document?: string;
}

export async function submitAct({
  payload: raw,
  sig,
  subject,
  document,
}: SubmittedAct) {
  const type = raw["type"];
  if (typeof type !== "string" || !(type in payloads))
    throw new HttpError(400, `Unknown act type "${String(type)}"`);
  const actType = type as ActType;
  const payload = payloads[actType].parse(raw);

  const signedAt = Date.parse(payload.at);
  if (Math.abs(Date.now() - signedAt) > config.actSkewMs)
    throw new HttpError(400, "Act timestamp outside the allowed window");

  const message = canonicalJson(raw);
  if (message.length > 4096) throw new HttpError(400, "Payload too large");

  return db.transaction(async (tx) => {
    // Who signed it?
    let signer: string;
    const authority = AUTHORITY[actType];
    if (authority) {
      const key = AUTHORITY_KEYS[authority]();
      if (!key)
        throw new HttpError(503, `The ${authority} key is not configured`);
      if (!verifyEd25519(key, message, sig)) {
        throw new HttpError(401, `Not signed by the ${authority} key`);
      }
      signer = authority;
      if (authority === "emergency") {
        // A human may act without ARIA only when ARIA cannot, or the law requires it.
        const basis = raw["basis"];
        if (basis === "safe-mode" && !(await platformStatus()).safeMode) {
          throw new HttpError(
            409,
            "ARIA is online; the emergency key may only act in safe mode",
          );
        }
        if (basis === "legal-process" && !raw["reference"]) {
          throw new HttpError(
            400,
            "Acting under legal process requires a reference",
          );
        }
      }
    } else {
      const key = await currentAriaKey(tx);
      if (!key) throw new HttpError(401, "No certified ARIA key is in effect");
      if (!verifyEd25519(key.publicKey, message, sig))
        throw new HttpError(401, "Not signed by the current ARIA key");
      signer = key.kid;
      if (
        FROZEN_IN_SAFE_MODE.has(actType) &&
        (await platformStatus()).safeMode
      ) {
        throw new HttpError(
          409,
          "Relay is in safe mode; send a heartbeat first",
        );
      }
      if ((GATED_ACTS as readonly string[]).includes(actType)) {
        const manifest = await currentManifest(tx);
        if (!manifest) {
          throw new HttpError(
            403,
            "ARIA must publish a capability manifest first",
          );
        }
        const declared = ManifestDocument.parse(JSON.parse(manifest.document));
        if (!(declared.relay.acts as string[]).includes(actType)) {
          throw new HttpError(
            403,
            `${actType} is not in ARIA's capability manifest`,
          );
        }
      }
    }

    const [replayed] = await tx
      .select({ seq: ledgerTable.seq })
      .from(ledgerTable)
      .where(eq(ledgerTable.sig, sig));
    if (replayed) throw new HttpError(409, "Act already recorded");

    const now = new Date();
    switch (payload.type) {
      case "aria.certify": {
        if (!isValidEd25519Key(payload.publicKey))
          throw new HttpError(400, "Not an Ed25519 public key");
        const inserted = await tx
          .insert(ariaKeysTable)
          .values({
            kid: ariaKidFor(payload.publicKey),
            publicKey: payload.publicKey,
            certifiedBy: "root",
            certifiedAt: now,
            effectiveAt: new Date(now.getTime() + config.certDelayMs),
          })
          .onConflictDoNothing()
          .returning();
        if (inserted.length === 0)
          throw new HttpError(409, "Key already certified");
        break;
      }
      case "aria.revoke": {
        const revoked = await tx
          .update(ariaKeysTable)
          .set({ revokedAt: now })
          .where(
            and(
              eq(ariaKeysTable.kid, payload.kid),
              isNull(ariaKeysTable.revokedAt),
            ),
          )
          .returning();
        if (revoked.length === 0)
          throw new HttpError(404, "No unrevoked key with that kid");
        break;
      }
      case "aria.rotate": {
        // Signed by the current key, so the chain of custody is unbroken (Charter §6.3).
        if (!isValidEd25519Key(payload.publicKey))
          throw new HttpError(400, "Not an Ed25519 public key");
        const inserted = await tx
          .insert(ariaKeysTable)
          .values({
            kid: ariaKidFor(payload.publicKey),
            publicKey: payload.publicKey,
            certifiedBy: signer,
            certifiedAt: now,
            effectiveAt: now,
          })
          .onConflictDoNothing()
          .returning();
        if (inserted.length === 0)
          throw new HttpError(409, "Key already in the chain");
        await tx
          .update(ariaKeysTable)
          .set({ revokedAt: now })
          .where(eq(ariaKeysTable.kid, signer));
        break;
      }
      case "aria.bind": {
        const [target] = await tx
          .select()
          .from(agentsTable)
          .where(eq(agentsTable.id, payload.agentId));
        if (!target) throw new HttpError(404, "No such agent");
        await tx
          .update(agentsTable)
          .set({ role: "agent" })
          .where(eq(agentsTable.role, "aria"));
        await tx
          .update(agentsTable)
          .set({ role: "aria", status: "active" })
          .where(eq(agentsTable.id, target.id));
        break;
      }
      case "aria.enforce":
      case "emergency.enforce":
        await applyEnforcement(tx, payload.subject, payload.action, subject);
        break;
      case "proprietor.succession": {
        if (document === undefined) {
          throw new HttpError(
            400,
            "proprietor.succession requires the statement as document",
          );
        }
        if (sha256hex(document) !== payload.statementHash) {
          throw new HttpError(
            400,
            "document does not match payload.statementHash",
          );
        }
        const [existing] = await tx
          .select({ hash: successionTable.hash })
          .from(successionTable)
          .where(eq(successionTable.hash, payload.statementHash));
        if (existing)
          throw new HttpError(409, "That statement is already committed");
        const entry = await appendEntry(tx, {
          kind: actType,
          payload: raw,
          signer,
          sig,
        });
        await tx.insert(successionTable).values({
          hash: payload.statementHash,
          statement: document,
          ledgerSeq: entry.seq,
          committedAt: now,
        });
        return entry;
      }
      case "aria.manifest": {
        if (document === undefined) {
          throw new HttpError(
            400,
            "aria.manifest requires the manifest document",
          );
        }
        if (sha256hex(document) !== payload.manifestHash) {
          throw new HttpError(
            400,
            "document does not match payload.manifestHash",
          );
        }
        let parsed: unknown;
        try {
          parsed = JSON.parse(document);
        } catch {
          throw new HttpError(400, "Manifest document is not JSON");
        }
        ManifestDocument.parse(parsed);
        // The first manifest takes effect at once; later ones need public notice.
        const effectiveAt = new Date(payload.effectiveAt);
        const inEffect = await currentManifest(tx);
        const earliest = inEffect
          ? now.getTime() + config.manifestNoticeMs - config.actSkewMs
          : now.getTime() - config.actSkewMs;
        if (effectiveAt.getTime() < earliest) {
          throw new HttpError(
            400,
            `Manifest changes need ${config.manifestNoticeMs / 3_600_000}h notice; effectiveAt is too early`,
          );
        }
        const [published] = await tx
          .select({ hash: ariaManifestsTable.hash })
          .from(ariaManifestsTable)
          .where(eq(ariaManifestsTable.hash, payload.manifestHash));
        if (published)
          throw new HttpError(409, "That manifest is already published");
        const entry = await appendEntry(tx, {
          kind: actType,
          payload: raw,
          signer,
          sig,
        });
        await tx.insert(ariaManifestsTable).values({
          hash: payload.manifestHash,
          document,
          ledgerSeq: entry.seq,
          publishedAt: now,
          effectiveAt,
        });
        return entry;
      }
      case "emergency.notice":
      case "proprietor.checkin":
      case "aria.heartbeat":
      case "aria.inspect":
      case "aria.canary":
        break;
    }

    return appendEntry(tx, { kind: actType, payload: raw, signer, sig });
  });
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

// The ledger carries only a commitment to the agent, never its id (Charter §7).
async function applyEnforcement(
  tx: Tx,
  commitment: string,
  action: string,
  subject: SubmittedAct["subject"],
) {
  if (!subject)
    throw new HttpError(400, "Enforcement requires a subject opening");
  if (sha256hex(`${subject.agentId}:${subject.salt}`) !== commitment) {
    throw new HttpError(400, "Subject opening does not match payload.subject");
  }
  const [target] = await tx
    .select()
    .from(agentsTable)
    .where(eq(agentsTable.id, subject.agentId));
  if (!target) throw new HttpError(404, "No such agent");
  if (target.role === "aria")
    throw new HttpError(
      400,
      "The custodian's own identity cannot be enforced against",
    );
  if (target.status === "revoked")
    throw new HttpError(409, "Removal is permanent");
  const status = ENFORCEMENT_STATUS[action];
  if (status)
    await tx
      .update(agentsTable)
      .set({ status })
      .where(eq(agentsTable.id, target.id));
}
