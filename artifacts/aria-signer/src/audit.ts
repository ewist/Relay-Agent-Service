import { appendFileSync } from "node:fs";
import path from "node:path";

// Local, append-only record of every request the signer handled. Message
// bodies are never written here.
export function audit(dataDir: string, event: Record<string, unknown>) {
  const line = JSON.stringify({ at: new Date().toISOString(), ...event });
  appendFileSync(path.join(dataDir, "audit.log"), `${line}\n`, { mode: 0o600 });
}
