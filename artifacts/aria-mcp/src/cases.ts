import { randomBytes } from "node:crypto";
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { config } from "./config";

// Everything ARIA receives becomes a case: a report (Charter §3, T1) or a
// plain message such as an appeal or a question. Relay deletes messages once
// they are fetched, so this is the only copy. Charter §2.5: anything attached
// to an open matter is kept until it is resolved, then deleted. Closing a
// case deletes its file; only the ledger entries remain.

export interface ReportedMessage {
  from: string;
  to: string;
  sentAt: string;
  body: string;
  verified: boolean;
}

export interface Case {
  id: string;
  kind: "report" | "message";
  openedAt: string;
  from: string;
  fromVerified: boolean;
  receivedAt: string;
  body: string;
  report?: {
    about: string;
    reason: string;
    charterRef: string | null;
    verified: boolean;
    messages: ReportedMessage[];
  };
  /** Ledger entries this case produced, so the record can be traced after the file is gone. */
  ledger: { seq: number; kind: string; summary: string }[];
}

const dir = join(config.dataDir, "cases");

function ensureDir() {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
}

function file(id: string) {
  if (!/^case_[A-Za-z0-9_-]+$/.test(id)) throw new Error(`Bad case id: ${id}`);
  return join(dir, `${id}.json`);
}

export function saveCase(c: Case) {
  ensureDir();
  writeFileSync(file(c.id), JSON.stringify(c, null, 2), { mode: 0o600 });
}

export function newCaseId() {
  return `case_${randomBytes(6).toString("base64url")}`;
}

export function getCase(id: string): Case {
  try {
    return JSON.parse(readFileSync(file(id), "utf8")) as Case;
  } catch {
    throw new Error(`No open case ${id}`);
  }
}

export function listCases(): Case[] {
  ensureDir();
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")) as Case)
    .sort((a, b) => a.openedAt.localeCompare(b.openedAt));
}

export function recordOnCase(
  id: string | undefined,
  entry: { seq: number; kind: string; summary: string },
) {
  if (!id) return;
  const c = getCase(id);
  c.ledger.push(entry);
  saveCase(c);
}

export function deleteCase(id: string) {
  rmSync(file(id));
}
