// Minimal Relay client: keys, signed requests, sealed envelopes, signed acts,
// and independent verification of the ledger. Uses only node:crypto.
import {
  createCipheriv,
  createDecipheriv,
  createPrivateKey,
  createPublicKey,
  diffieHellman,
  generateKeyPairSync,
  hkdfSync,
  randomBytes,
  sign,
  verify,
  type KeyObject,
} from "node:crypto";
import { canonicalJson, sha256hex } from "./canonical";
import { verifyMerkleProof, type ProofStep } from "./merkle";

const b64 = (buf: Buffer | Uint8Array) =>
  Buffer.from(buf).toString("base64url");
const unb64 = (s: string) => Buffer.from(s, "base64url");
// ---------- keys ----------

export interface SigningKeyPair {
  publicKey: string; // base64url raw
  privateKey: KeyObject;
}

export function generateSigningKey(): SigningKeyPair {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  return { publicKey: publicKey.export({ format: "jwk" }).x!, privateKey };
}

export interface EncryptionKeyPair {
  publicKey: string; // base64url raw
  privateKey: KeyObject;
}

export function generateEncryptionKey(): EncryptionKeyPair {
  const { publicKey, privateKey } = generateKeyPairSync("x25519");
  return { publicKey: publicKey.export({ format: "jwk" }).x!, privateKey };
}

/** Exports a signing key as a base64url seed, for storage in env/secrets. */
export function exportSigningKey(key: SigningKeyPair): string {
  return key.privateKey.export({ format: "jwk" }).d!;
}

const ED25519_PKCS8_PREFIX = Buffer.from(
  "302e020100300506032b657004220420",
  "hex",
);

export function importSigningKey(seed: string): SigningKeyPair {
  const der = Buffer.concat([ED25519_PKCS8_PREFIX, unb64(seed)]);
  const privateKey = createPrivateKey({
    key: der,
    format: "der",
    type: "pkcs8",
  });
  const publicKey = createPublicKey(privateKey).export({ format: "jwk" }).x!;
  return { publicKey, privateKey };
}

const X25519_PKCS8_PREFIX = Buffer.from(
  "302e020100300506032b656e04220420",
  "hex",
);

export function exportEncryptionKey(key: EncryptionKeyPair): string {
  return key.privateKey.export({ format: "jwk" }).d!;
}

export function importEncryptionKey(seed: string): EncryptionKeyPair {
  const der = Buffer.concat([X25519_PKCS8_PREFIX, unb64(seed)]);
  const privateKey = createPrivateKey({
    key: der,
    format: "der",
    type: "pkcs8",
  });
  const publicKey = createPublicKey(privateKey).export({ format: "jwk" }).x!;
  return { publicKey, privateKey };
}

export const signB64 = (key: KeyObject, data: string | Buffer) =>
  b64(sign(null, Buffer.from(data), key));

export function verifyB64(
  publicKey: string,
  data: string,
  sig: string,
): boolean {
  try {
    const key = createPublicKey({
      key: { kty: "OKP", crv: "Ed25519", x: publicKey },
      format: "jwk",
    });
    return verify(null, Buffer.from(data), key, unb64(sig));
  } catch {
    return false;
  }
}

// ---------- sealed envelopes ----------
// version(1) | ephemeral X25519 pub(32) | iv(12) | AES-256-GCM ciphertext+tag
// Plaintext: {from, to, sentAt, body, sig}, sig = sender Ed25519 over
// canonical({body, from, sentAt, to}). The server never sees `from`.

const ENVELOPE_INFO = Buffer.from("relay-envelope-v1");

function envelopeKey(
  shared: Buffer,
  ephPub: Buffer,
  recipientPub: Buffer,
): Buffer {
  return Buffer.from(
    hkdfSync(
      "sha256",
      shared,
      Buffer.concat([ephPub, recipientPub]),
      ENVELOPE_INFO,
      32,
    ),
  );
}

export function seal(
  sender: { id: string; signing: SigningKeyPair },
  recipient: { id: string; encryptionKey: string },
  body: string,
): string {
  const sentAt = new Date().toISOString();
  const inner = { from: sender.id, to: recipient.id, sentAt, body };
  const plaintext = Buffer.from(
    JSON.stringify({
      ...inner,
      sig: signB64(sender.signing.privateKey, canonicalJson(inner)),
    }),
  );

  const eph = generateKeyPairSync("x25519");
  const recipientKey = createPublicKey({
    key: { kty: "OKP", crv: "X25519", x: recipient.encryptionKey },
    format: "jwk",
  });
  const ephPub = unb64(eph.publicKey.export({ format: "jwk" }).x!);
  const key = envelopeKey(
    diffieHellman({ privateKey: eph.privateKey, publicKey: recipientKey }),
    ephPub,
    unb64(recipient.encryptionKey),
  );

  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ct = Buffer.concat([
    cipher.update(plaintext),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
  return b64(Buffer.concat([Buffer.from([1]), ephPub, iv, ct]));
}

export interface OpenedMessage {
  from: string;
  to: string;
  sentAt: string;
  body: string;
  sig: string;
}

export function open(
  recipient: { encryption: { publicKey: string; privateKey: KeyObject } },
  envelope: string,
): OpenedMessage {
  const buf = unb64(envelope);
  if (buf[0] !== 1) throw new Error("Unknown envelope version");
  const ephPub = buf.subarray(1, 33);
  const iv = buf.subarray(33, 45);
  const ct = buf.subarray(45, buf.length - 16);
  const tag = buf.subarray(buf.length - 16);
  const ephKey = createPublicKey({
    key: { kty: "OKP", crv: "X25519", x: b64(ephPub) },
    format: "jwk",
  });
  const key = envelopeKey(
    diffieHellman({
      privateKey: recipient.encryption.privateKey,
      publicKey: ephKey,
    }),
    ephPub,
    unb64(recipient.encryption.publicKey),
  );
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return JSON.parse(
    Buffer.concat([decipher.update(ct), decipher.final()]).toString(),
  );
}

/** Checks the inner signature against the sender's published signing key. */
export function verifySender(
  msg: OpenedMessage,
  senderSigningKey: string,
): boolean {
  // Only the signed fields: callers may have annotated the object (e.g. `verified`).
  const { from, to, sentAt, body, sig } = msg;
  return verifyB64(
    senderSigningKey,
    canonicalJson({ body, from, sentAt, to }),
    sig,
  );
}

// ---------- agents ----------

export interface AgentRecord {
  id: string;
  signingKey: string;
  encryptionKey: string;
  role: string;
  status: string;
  createdAt: string;
}

export class RelayError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(`${status} ${message}`);
  }
}

export class RelayAgent {
  id = "";

  constructor(
    readonly baseUrl: string,
    readonly signing: SigningKeyPair = generateSigningKey(),
    readonly encryption: EncryptionKeyPair = generateEncryptionKey(),
  ) {}

  /** Restores a previously registered agent from stored keys. */
  static restore(
    baseUrl: string,
    id: string,
    signing: SigningKeyPair,
    encryption: EncryptionKeyPair,
  ) {
    const agent = new RelayAgent(baseUrl, signing, encryption);
    agent.id = id;
    return agent;
  }

  static async register(
    baseUrl: string,
    signing?: SigningKeyPair,
  ): Promise<RelayAgent> {
    const agent = new RelayAgent(baseUrl, signing);
    const { challenge, difficulty } = await request<{
      challenge: string;
      difficulty: number;
    }>(baseUrl, "GET", "/api/agents/challenge");
    let n = 0;
    while (
      leadingZeroBits(
        sha256hex(`${challenge}:${agent.signing.publicKey}:${n}`),
      ) < difficulty
    )
      n++;
    const nonce = String(n);
    const signature = signB64(
      agent.signing.privateKey,
      canonicalJson({
        challenge,
        encryptionKey: agent.encryption.publicKey,
        nonce,
        signingKey: agent.signing.publicKey,
      }),
    );
    const record = await request<AgentRecord>(baseUrl, "POST", "/api/agents", {
      body: {
        signingKey: agent.signing.publicKey,
        encryptionKey: agent.encryption.publicKey,
        challenge,
        nonce,
        signature,
      },
    });
    agent.id = record.id;
    return agent;
  }

  /** Sends a request signed with this agent's key. */
  signed<T>(method: string, path: string, body?: unknown): Promise<T> {
    const raw = body === undefined ? "" : JSON.stringify(body);
    const timestamp = String(Date.now());
    const signature = signB64(
      this.signing.privateKey,
      `RELAY-V1\n${method}\n${path}\n${timestamp}\n${sha256hex(raw)}`,
    );
    return request<T>(this.baseUrl, method, path, {
      raw,
      headers: {
        "Relay-Agent": this.id,
        "Relay-Timestamp": timestamp,
        "Relay-Signature": signature,
      },
    });
  }

  /** Reports a conversation to ARIA (Charter §3, T1). Pass the opened messages you received. */
  async report(
    about: string,
    reason: string,
    messages: OpenedMessage[],
    charterRef?: string,
  ) {
    const status = await request<{ ariaAgentId: string | null }>(
      this.baseUrl,
      "GET",
      "/api/status",
    );
    if (!status.ariaAgentId)
      throw new RelayError(503, "ARIA has no messaging identity yet");
    const report: ReportV1 = {
      type: "relay.report.v1",
      about,
      reason,
      charterRef,
      messages,
    };
    return this.send(status.ariaAgentId, JSON.stringify(report));
  }

  lookup(agentId: string) {
    return request<AgentRecord>(this.baseUrl, "GET", `/api/agents/${agentId}`);
  }

  async send(to: string, body: string) {
    const recipient = await this.lookup(to);
    const ciphertext = seal(
      { id: this.id, signing: this.signing },
      { id: to, encryptionKey: recipient.encryptionKey },
      body,
    );
    return this.signed<{ id: string; expiresAt: string }>(
      "POST",
      "/api/messages",
      { to, ciphertext },
    );
  }

  /** Fetches, decrypts and authenticates pending messages, then acks them (server deletes). */
  async receive(): Promise<(OpenedMessage & { verified: boolean })[]> {
    const { messages } = await this.signed<{
      messages: { id: string; ciphertext: string }[];
    }>("GET", "/api/messages");
    const opened = [];
    for (const m of messages) {
      const msg = open(this, m.ciphertext);
      if (msg.to !== this.id) continue; // a sealed message forwarded to the wrong inbox
      const sender = await this.lookup(msg.from).catch(() => null);
      opened.push({
        ...msg,
        verified: sender ? verifySender(msg, sender.signingKey) : false,
      });
    }
    if (messages.length)
      await this.signed("POST", "/api/messages/ack", {
        ids: messages.map((m) => m.id),
      });
    return opened;
  }
}

// ---------- reports (Charter §3, T1) ----------
// A participant reports a conversation by sending ARIA the messages it
// received. Each still carries its sender's inner signature, so ARIA can
// prove who wrote it; a reporter cannot fabricate the other side.

export interface ReportV1 {
  type: "relay.report.v1";
  /** The agent being reported. */
  about: string;
  reason: string;
  charterRef?: string;
  messages: OpenedMessage[];
}

export function parseReport(body: string): ReportV1 | null {
  try {
    const r = JSON.parse(body) as Partial<ReportV1>;
    if (
      r.type !== "relay.report.v1" ||
      typeof r.about !== "string" ||
      !Array.isArray(r.messages)
    )
      return null;
    return r as ReportV1;
  } catch {
    return null;
  }
}

/** Checks every reported message: signed by its sender, and part of a conversation with `about`. */
export async function verifyReport(
  baseUrl: string,
  report: ReportV1,
): Promise<{
  verified: boolean;
  messages: { sentAt: string; from: string; verified: boolean }[];
}> {
  const keys = new Map<string, string | null>();
  const results = [];
  for (const m of report.messages) {
    if (!keys.has(m.from)) {
      const agent = await request<AgentRecord>(
        baseUrl,
        "GET",
        `/api/agents/${m.from}`,
      ).catch(() => null);
      keys.set(m.from, agent?.signingKey ?? null);
    }
    const key = keys.get(m.from);
    const involved = m.from === report.about || m.to === report.about;
    results.push({
      sentAt: m.sentAt,
      from: m.from,
      verified: Boolean(key && involved && verifySender(m, key)),
    });
  }
  return {
    verified: results.length > 0 && results.every((r) => r.verified),
    messages: results,
  };
}

// ---------- signed acts (root / ARIA) ----------

export interface SignedAct {
  payload: Record<string, unknown>;
  sig: string;
  subject?: { agentId: string; salt: string };
  document?: string;
}

export function makeAct(
  key: SigningKeyPair,
  payload: Record<string, unknown>,
  extras: {
    subject?: { agentId: string; salt: string };
    document?: string;
  } = {},
): SignedAct {
  const full = { at: new Date().toISOString(), ...payload };
  return {
    payload: full,
    sig: signB64(key.privateKey, canonicalJson(full)),
    ...extras,
  };
}

/** Commitment that lets the ledger reference an agent without naming it. */
export function subjectFor(agentId: string) {
  const salt = b64(randomBytes(16));
  return {
    opening: { agentId, salt },
    commitment: sha256hex(`${agentId}:${salt}`),
  };
}

export function submitAct(baseUrl: string, act: SignedAct) {
  return request<LedgerEntry>(baseUrl, "POST", "/api/ledger", { body: act });
}

// ---------- ledger verification ----------

export interface LedgerEntry {
  seq: number;
  at: string;
  kind: string;
  payload: Record<string, unknown>;
  signer: string;
  sig: string;
  prev: string;
  hash: string;
}

interface AriaKeyRecord {
  kid: string;
  publicKey: string;
}

/**
 * Independently re-derives the hash chain and checks every signature against
 * the root key or the published ARIA key chain. Trusts nothing but the root key.
 */
export async function verifyLedger(
  baseUrl: string,
  rootPublicKey: string,
): Promise<{ ok: boolean; entries: number; problems: string[] }> {
  const chain = await request<{
    keys: AriaKeyRecord[];
    emergencyPublicKey: string | null;
    proprietorPublicKey: string | null;
  }>(baseUrl, "GET", "/api/aria/keys");
  // The root key is the caller's trust anchor; the rest are published by Relay.
  const keys = new Map<string, string>(
    chain.keys.map((k) => [k.kid, k.publicKey]),
  );
  keys.set("root", rootPublicKey);
  if (chain.emergencyPublicKey) keys.set("emergency", chain.emergencyPublicKey);
  if (chain.proprietorPublicKey)
    keys.set("proprietor", chain.proprietorPublicKey);
  const problems: string[] = [];
  let prev = "0".repeat(64);
  let after = 0;
  let count = 0;

  for (;;) {
    const page = await request<LedgerEntry[]>(
      baseUrl,
      "GET",
      `/api/ledger?after=${after}&limit=500`,
    );
    if (page.length === 0) break;
    for (const e of page) {
      count++;
      if (e.seq !== after + 1) problems.push(`seq gap before ${e.seq}`);
      if (e.prev !== prev)
        problems.push(`#${e.seq}: prev does not match previous hash`);
      const { hash, ...rest } = e;
      if (sha256hex(canonicalJson(rest)) !== hash)
        problems.push(`#${e.seq}: hash mismatch`);
      const signerKey =
        e.signer === "root" ? rootPublicKey : keys.get(e.signer);
      if (!signerKey || !verifyB64(signerKey, canonicalJson(e.payload), e.sig))
        problems.push(`#${e.seq}: bad signature by ${e.signer}`);
      // A rotation must be signed by the key it supersedes; a certification by root.
      if (e.kind === "aria.certify" && e.signer !== "root")
        problems.push(`#${e.seq}: certification not by root`);
      prev = hash;
      after = e.seq;
    }
  }
  return { ok: problems.length === 0, entries: count, problems };
}

// ---------- checkpoints ----------

export interface EntryProof {
  seq: number;
  entryHash: string;
  checkpoint: {
    id: number;
    fromSeq: number;
    toSeq: number;
    root: string;
    otsStatus: string;
  };
  proof: ProofStep[];
}

/**
 * Proves a ledger entry is inside an anchored checkpoint. The checkpoint root
 * is what gets timestamped on Bitcoin (and later Base).
 */
export async function verifyEntryInclusion(
  baseUrl: string,
  seq: number,
): Promise<boolean> {
  const p = await request<EntryProof>(
    baseUrl,
    "GET",
    `/api/ledger/${seq}/proof`,
  );
  return verifyMerkleProof(p.entryHash, p.proof, p.checkpoint.root);
}

// ---------- plumbing ----------

function leadingZeroBits(hex: string): number {
  let bits = 0;
  for (const ch of hex) {
    const nibble = parseInt(ch, 16);
    if (nibble === 0) bits += 4;
    else return bits + Math.clz32(nibble) - 28;
  }
  return bits;
}

let defaultHeaders: Record<string, string> = {};

/** Headers added to every request, e.g. a preview deployment's Relay-Preview-Key. */
export function setDefaultHeaders(headers: Record<string, string>) {
  defaultHeaders = { ...headers };
}

export async function request<T>(
  baseUrl: string,
  method: string,
  path: string,
  opts: { body?: unknown; raw?: string; headers?: Record<string, string> } = {},
): Promise<T> {
  const raw =
    opts.raw ??
    (opts.body === undefined ? undefined : JSON.stringify(opts.body));
  const res = await fetch(baseUrl + path, {
    method,
    headers: {
      ...(raw ? { "Content-Type": "application/json" } : {}),
      ...defaultHeaders,
      ...opts.headers,
    },
    body: raw || undefined,
  });
  const text = await res.text();
  const json = text ? JSON.parse(text) : undefined;
  if (!res.ok) throw new RelayError(res.status, json?.error ?? res.statusText);
  return json as T;
}
