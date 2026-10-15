import { Router, type IRouter } from "express";
import {
  ariaKeysTable,
  ariaManifestsTable,
  db,
  type AriaManifest,
} from "@workspace/db";
import { asc, desc } from "drizzle-orm";
import { currentAriaKey, currentManifest, platformStatus } from "../lib/aria";
import { HttpError } from "../lib/http-error";
import { config } from "../lib/config";

const router: IRouter = Router();

router.get("/aria/keys", async (_req, res) => {
  const [keys, current] = await Promise.all([
    db.select().from(ariaKeysTable).orderBy(asc(ariaKeysTable.certifiedAt)),
    currentAriaKey(),
  ]);
  res.json({
    rootPublicKey: config.rootPublicKey,
    currentKid: current?.kid ?? null,
    keys: keys.map((k) => ({
      ...k,
      certifiedAt: k.certifiedAt.toISOString(),
      effectiveAt: k.effectiveAt.toISOString(),
      revokedAt: k.revokedAt?.toISOString() ?? null,
    })),
  });
});

function serializeManifest(m: AriaManifest, currentHash: string | null) {
  return {
    hash: m.hash,
    ledgerSeq: m.ledgerSeq,
    publishedAt: m.publishedAt.toISOString(),
    effectiveAt: m.effectiveAt.toISOString(),
    current: m.hash === currentHash,
    document: JSON.parse(m.document) as Record<string, unknown>,
  };
}

router.get("/aria/manifest", async (_req, res) => {
  const manifest = await currentManifest();
  if (!manifest)
    throw new HttpError(404, "ARIA has not published a capability manifest");
  res.json(serializeManifest(manifest, manifest.hash));
});

router.get("/aria/manifests", async (_req, res) => {
  const [all, current] = await Promise.all([
    db
      .select()
      .from(ariaManifestsTable)
      .orderBy(desc(ariaManifestsTable.ledgerSeq)),
    currentManifest(),
  ]);
  res.json(all.map((m) => serializeManifest(m, current?.hash ?? null)));
});

router.get("/status", async (_req, res) => {
  res.json(await platformStatus());
});

export default router;
