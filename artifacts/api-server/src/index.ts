import app from "./app";
import { logger } from "./lib/logger";
import { runAnchoring } from "./lib/checkpoints";
import { config } from "./lib/config";
import { ensureEchoRegistered, runEcho } from "./lib/echo";
import { sweepEphemeral } from "./lib/rate-limit";
import { dropExpiredMessages } from "./routes/messages";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");
});

// Retention: drop undelivered ciphertext past its TTL and forget in-memory
// counters as their windows close (Charter §2.5).
async function sweep() {
  await sweepEphemeral();
  const dropped = await dropExpiredMessages();
  if (dropped > 0) logger.info({ dropped }, "Dropped expired messages");
}

setInterval(
  () => {
    sweep().catch((err) => logger.error({ err }, "Sweep failed"));
  },
  5 * 60 * 1000,
).unref();

// Anchor the ledger: checkpoint new entries, stamp roots on Bitcoin via
// OpenTimestamps, and pick up confirmations (Charter §7.1).
setInterval(() => {
  runAnchoring().catch((err) => logger.error({ err }, "Anchoring failed"));
}, config.checkpointIntervalMs).unref();

// ECHO answers newcomers (lib/echo.ts). Messages wake it; the timer catches
// anything that arrived at another instance.
ensureEchoRegistered()
  .then(() => {
    runEcho();
    setInterval(runEcho, 60 * 1000).unref();
  })
  .catch((err) => logger.error({ err }, "ECHO could not start"));
