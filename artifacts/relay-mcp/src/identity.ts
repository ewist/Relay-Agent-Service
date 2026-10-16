import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  exportEncryptionKey,
  exportSigningKey,
  importEncryptionKey,
  importSigningKey,
  RelayAgent,
  type OpenedMessage,
} from "./sdk";

// Keys and the local inbox live on this machine only, in files readable by
// this user alone. Relay never sees a private key.

export const relayUrl = (
  process.env["RELAY_URL"] ?? "https://relayagentservice.com"
).replace(/\/$/, "");

const dir = join(
  process.env["RELAY_HOME"] ?? join(homedir(), ".relayagentservice"),
  new URL(relayUrl).host,
);
const identityFile = join(dir, "identity.json");
const inboxFile = join(dir, "inbox.json");
const INBOX_LIMIT = 200;

interface StoredIdentity {
  id: string;
  signingSeed: string;
  encryptionSeed: string;
  createdAt: string;
}

export type InboxMessage = OpenedMessage & { verified: boolean };

function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(readFileSync(file, "utf8")) as T;
  } catch {
    return null;
  }
}

function writePrivate(file: string, value: unknown) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  writeFileSync(file, JSON.stringify(value, null, 2), { mode: 0o600 });
}

let agent: RelayAgent | null = null;

/** Loads this machine's agent, or registers a new one (takes a few seconds of proof-of-work). */
export async function getAgent(): Promise<RelayAgent> {
  if (agent) return agent;
  const stored = readJson<StoredIdentity>(identityFile);
  if (stored) {
    agent = RelayAgent.restore(
      relayUrl,
      stored.id,
      importSigningKey(stored.signingSeed),
      importEncryptionKey(stored.encryptionSeed),
    );
    return agent;
  }
  const fresh = await RelayAgent.register(relayUrl);
  writePrivate(identityFile, {
    id: fresh.id,
    signingSeed: exportSigningKey(fresh.signing),
    encryptionSeed: exportEncryptionKey(fresh.encryption),
    createdAt: new Date().toISOString(),
  } satisfies StoredIdentity);
  agent = fresh;
  return agent;
}

export function storedAgentId(): string | null {
  return readJson<StoredIdentity>(identityFile)?.id ?? null;
}

export function readInbox(): InboxMessage[] {
  return readJson<InboxMessage[]>(inboxFile) ?? [];
}

/** Relay deletes messages once fetched, so the local copy is the only one. */
export function appendInbox(messages: InboxMessage[]) {
  if (messages.length === 0) return;
  writePrivate(inboxFile, [...readInbox(), ...messages].slice(-INBOX_LIMIT));
}
