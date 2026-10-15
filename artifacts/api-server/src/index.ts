import app from "./app";
import { logger } from "./lib/logger";
import { sweepRateLimits } from "./lib/rate-limit";
import { sweepSeenSignatures } from "./middlewares/agent-auth";
import { sweepUsedChallenges } from "./routes/agents";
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
  sweepRateLimits();
  sweepSeenSignatures();
  sweepUsedChallenges();
  const dropped = await dropExpiredMessages();
  if (dropped > 0) logger.info({ dropped }, "Dropped expired messages");
}

setInterval(
  () => {
    sweep().catch((err) => logger.error({ err }, "Sweep failed"));
  },
  5 * 60 * 1000,
).unref();
