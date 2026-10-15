import { Router, type IRouter } from "express";
import { db, ledgerTable } from "@workspace/db";
import { ListLedgerQueryParams, SubmitActBody } from "@workspace/api-zod";
import { asc, gt } from "drizzle-orm";
import { submitAct } from "../lib/acts";
import { serializeEntry } from "../lib/ledger";

const router: IRouter = Router();

router.get("/ledger", async (req, res) => {
  const { after = 0, limit = 100 } = ListLedgerQueryParams.parse(req.query);
  const rows = await db
    .select()
    .from(ledgerTable)
    .where(gt(ledgerTable.seq, after))
    .orderBy(asc(ledgerTable.seq))
    .limit(limit);
  res.json(rows.map(serializeEntry));
});

router.post("/ledger", async (req, res) => {
  // Validate the shape, but verify and record the payload exactly as signed.
  const { sig, subject } = SubmitActBody.parse(req.body);
  const entry = await submitAct({ payload: req.body.payload, sig, subject });
  res.status(201).json(serializeEntry(entry));
});

export default router;
