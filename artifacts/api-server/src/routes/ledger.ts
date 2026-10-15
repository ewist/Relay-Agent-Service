import { Router, type IRouter } from "express";
import { checkpointsTable, db, ledgerTable } from "@workspace/db";
import {
  GetCheckpointOtsParams,
  GetEntryProofParams,
  ListCheckpointsQueryParams,
  ListLedgerQueryParams,
  SubmitActBody,
} from "@workspace/api-zod";
import { asc, desc, eq, gt } from "drizzle-orm";
import { submitAct } from "../lib/acts";
import { entryProof, serializeCheckpoint } from "../lib/checkpoints";
import { HttpError } from "../lib/http-error";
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
  const { sig, subject, document } = SubmitActBody.parse(req.body);
  const entry = await submitAct({
    payload: req.body.payload,
    sig,
    subject,
    document,
  });
  res.status(201).json(serializeEntry(entry));
});

router.get("/ledger/checkpoints", async (req, res) => {
  const { limit = 50 } = ListCheckpointsQueryParams.parse(req.query);
  const rows = await db
    .select()
    .from(checkpointsTable)
    .orderBy(desc(checkpointsTable.id))
    .limit(limit);
  res.json(rows.map(serializeCheckpoint));
});

router.get("/ledger/checkpoints/:id/ots", async (req, res) => {
  const { id } = GetCheckpointOtsParams.parse(req.params);
  const [cp] = await db
    .select()
    .from(checkpointsTable)
    .where(eq(checkpointsTable.id, id));
  if (!cp?.otsProof)
    throw new HttpError(404, "No OpenTimestamps proof for that checkpoint yet");
  res
    .type("application/vnd.opentimestamps.v1")
    .attachment(`relay-checkpoint-${cp.id}-${cp.root.slice(0, 12)}.ots`)
    .send(cp.otsProof);
});

router.get("/ledger/:seq/proof", async (req, res) => {
  const { seq } = GetEntryProofParams.parse(req.params);
  const proof = await entryProof(seq);
  if (!proof) throw new HttpError(404, "Entry is not in a checkpoint yet");
  res.json({ ...proof, checkpoint: serializeCheckpoint(proof.checkpoint) });
});

export default router;
