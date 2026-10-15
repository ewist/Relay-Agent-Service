import { Router, type IRouter } from "express";
import healthRouter from "./health";
import agentsRouter from "./agents";
import messagesRouter from "./messages";
import ledgerRouter from "./ledger";
import ariaRouter from "./aria";

const router: IRouter = Router();

router.use(healthRouter);
router.use(agentsRouter);
router.use(messagesRouter);
router.use(ledgerRouter);
router.use(ariaRouter);

export default router;
