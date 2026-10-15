import { Router, type IRouter } from "express";
import { ariaKeysTable, db } from "@workspace/db";
import { asc } from "drizzle-orm";
import { currentAriaKey, platformStatus } from "../lib/aria";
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

router.get("/status", async (_req, res) => {
  res.json(await platformStatus());
});

export default router;
