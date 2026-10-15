import { createHash } from "node:crypto";

// A small OpenTimestamps implementation: enough to stamp a digest on public
// calendars, merge their answers into a standard .ots file, upgrade pending
// attestations to Bitcoin ones, and report what a proof attests to.
// Format reference: https://github.com/opentimestamps/python-opentimestamps

const HEADER_MAGIC = Buffer.from(
  "004f70656e54696d657374616d7073000050726f6f6600bf89e2e884e89294",
  "hex",
);
const PENDING_TAG = "83dfe30d2ef90c8e";
const BITCOIN_TAG = "0588960d73d71901";
const OP_SHA256 = 0x08;
const MAX_ARG = 4096;

export const DEFAULT_CALENDARS = [
  "https://a.pool.opentimestamps.org",
  "https://b.pool.opentimestamps.org",
  "https://a.pool.eternitywall.com",
  "https://ots.btc.catallaxy.com",
];

// Pending attestations name the calendars' backend servers, not the pools a
// digest was submitted to. Only these are contacted when upgrading, matching
// the official client's default whitelist.
export const CALENDAR_WHITELIST = [
  "*.calendar.opentimestamps.org",
  "*.calendar.eternitywall.com",
  "*.calendar.catallaxy.com",
];

export function isWhitelistedCalendar(
  uri: string,
  whitelist = CALENDAR_WHITELIST,
): boolean {
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return false;
  }
  if (
    url.protocol !== "https:" ||
    url.pathname.replace(/\/$/, "") !== "" ||
    url.search
  )
    return false;
  return whitelist.some((pattern) =>
    pattern.startsWith("*.")
      ? url.hostname.endsWith(pattern.slice(1)) &&
        url.hostname.length > pattern.length - 1
      : url.hostname === pattern,
  );
}

type Attestation =
  | { kind: "pending"; uri: string }
  | { kind: "bitcoin"; height: number }
  | { kind: "unknown"; tag: string; payload: Buffer };

interface Op {
  tag: number;
  arg?: Buffer;
}

export interface Timestamp {
  msg: Buffer;
  attestations: Attestation[];
  ops: { op: Op; next: Timestamp }[];
}

// ---------- ops ----------

function applyOp(op: Op, msg: Buffer): Buffer {
  switch (op.tag) {
    case 0xf0:
      return Buffer.concat([msg, op.arg!]);
    case 0xf1:
      return Buffer.concat([op.arg!, msg]);
    case 0xf2:
      return Buffer.from(msg).reverse();
    case 0xf3:
      return Buffer.from(msg.toString("hex"));
    case 0x02:
      return createHash("sha1").update(msg).digest();
    case 0x03:
      return createHash("ripemd160").update(msg).digest();
    case 0x08:
      return createHash("sha256").update(msg).digest();
    // 0x67 (keccak256) is valid OTS but unused by the public calendars.
    default:
      throw new Error(`Unknown OTS op 0x${op.tag.toString(16)}`);
  }
}

const isBinaryOp = (tag: number) => tag === 0xf0 || tag === 0xf1;
const opKey = (op: Op) => `${op.tag}:${op.arg?.toString("hex") ?? ""}`;

// ---------- reading ----------

class Reader {
  pos = 0;
  constructor(readonly buf: Buffer) {}
  byte(): number {
    if (this.pos >= this.buf.length)
      throw new Error("Unexpected end of OTS data");
    return this.buf[this.pos++]!;
  }
  bytes(n: number): Buffer {
    if (this.pos + n > this.buf.length)
      throw new Error("Unexpected end of OTS data");
    const out = this.buf.subarray(this.pos, this.pos + n);
    this.pos += n;
    return out;
  }
  varuint(): number {
    let value = 0;
    let shift = 0;
    for (;;) {
      const b = this.byte();
      value += (b & 0x7f) * 2 ** shift;
      if (!(b & 0x80)) return value;
      shift += 7;
    }
  }
  varbytes(max = MAX_ARG): Buffer {
    const len = this.varuint();
    if (len > max) throw new Error("OTS field too long");
    return this.bytes(len);
  }
}

function readAttestation(r: Reader): Attestation {
  const tag = r.bytes(8).toString("hex");
  const payload = r.varbytes(8192);
  if (tag === PENDING_TAG)
    return {
      kind: "pending",
      uri: new Reader(payload).varbytes(1000).toString(),
    };
  if (tag === BITCOIN_TAG)
    return { kind: "bitcoin", height: new Reader(payload).varuint() };
  return { kind: "unknown", tag, payload };
}

function readTimestamp(r: Reader, msg: Buffer, depth = 0): Timestamp {
  if (depth > 256) throw new Error("OTS proof too deep");
  const ts: Timestamp = { msg, attestations: [], ops: [] };
  const item = (tag: number) => {
    if (tag === 0x00) {
      ts.attestations.push(readAttestation(r));
      return;
    }
    const op: Op = isBinaryOp(tag) ? { tag, arg: r.varbytes() } : { tag };
    ts.ops.push({ op, next: readTimestamp(r, applyOp(op, msg), depth + 1) });
  };
  let tag = r.byte();
  while (tag === 0xff) {
    item(r.byte());
    tag = r.byte();
  }
  item(tag);
  return ts;
}

// ---------- writing ----------

function varuint(n: number): Buffer {
  const out: number[] = [];
  do {
    let b = n % 128;
    n = Math.floor(n / 128);
    if (n > 0) b |= 0x80;
    out.push(b);
  } while (n > 0);
  return Buffer.from(out);
}

const varbytes = (b: Buffer) => Buffer.concat([varuint(b.length), b]);

function writeAttestation(a: Attestation): Buffer {
  if (a.kind === "pending") {
    return Buffer.concat([
      Buffer.from(PENDING_TAG, "hex"),
      varbytes(varbytes(Buffer.from(a.uri))),
    ]);
  }
  if (a.kind === "bitcoin") {
    return Buffer.concat([
      Buffer.from(BITCOIN_TAG, "hex"),
      varbytes(varuint(a.height)),
    ]);
  }
  return Buffer.concat([Buffer.from(a.tag, "hex"), varbytes(a.payload)]);
}

function writeTimestamp(ts: Timestamp): Buffer {
  const items: Buffer[] = [
    ...ts.attestations.map((a) =>
      Buffer.concat([Buffer.from([0x00]), writeAttestation(a)]),
    ),
    ...ts.ops.map(({ op, next }) =>
      Buffer.concat([
        Buffer.from([op.tag]),
        op.arg ? varbytes(op.arg) : Buffer.alloc(0),
        writeTimestamp(next),
      ]),
    ),
  ];
  if (items.length === 0) throw new Error("Empty OTS timestamp");
  const parts: Buffer[] = [];
  items.forEach((item, i) =>
    parts.push(
      i < items.length - 1 ? Buffer.concat([Buffer.from([0xff]), item]) : item,
    ),
  );
  return Buffer.concat(parts);
}

function merge(into: Timestamp, from: Timestamp): void {
  for (const a of from.attestations) {
    const key = JSON.stringify(a, (_k, v) =>
      Buffer.isBuffer(v) ? v.toString("hex") : v,
    );
    const exists = into.attestations.some(
      (b) =>
        JSON.stringify(b, (_k, v) =>
          Buffer.isBuffer(v) ? v.toString("hex") : v,
        ) === key,
    );
    if (!exists) into.attestations.push(a);
  }
  for (const { op, next } of from.ops) {
    const existing = into.ops.find((o) => opKey(o.op) === opKey(op));
    if (existing) merge(existing.next, next);
    else into.ops.push({ op, next });
  }
}

// ---------- detached .ots files ----------

/** Serializes a detached timestamp for a sha256 digest (a standard .ots file). */
export function encodeOtsFile(ts: Timestamp): Buffer {
  return Buffer.concat([
    HEADER_MAGIC,
    varuint(1),
    Buffer.from([OP_SHA256]),
    ts.msg,
    writeTimestamp(ts),
  ]);
}

export function decodeOtsFile(file: Buffer): Timestamp {
  const r = new Reader(file);
  if (!r.bytes(HEADER_MAGIC.length).equals(HEADER_MAGIC))
    throw new Error("Not an OpenTimestamps proof");
  if (r.varuint() !== 1) throw new Error("Unsupported OTS version");
  if (r.byte() !== OP_SHA256)
    throw new Error("Only sha256 detached timestamps are supported");
  const digest = r.bytes(32);
  const ts = readTimestamp(r, Buffer.from(digest));
  if (r.pos !== file.length) throw new Error("Trailing data in OTS proof");
  return ts;
}

// ---------- calendars ----------

const OTS_ACCEPT = "application/vnd.opentimestamps.v1";

/**
 * Submits a sha256 digest to each calendar and merges the answers.
 * Returns null if fewer than `minCalendars` responded.
 */
export async function stampDigest(
  digestHex: string,
  calendars = DEFAULT_CALENDARS,
  minCalendars = 2,
): Promise<{ proof: Buffer; calendars: string[] } | null> {
  const digest = Buffer.from(digestHex, "hex");
  const root: Timestamp = { msg: digest, attestations: [], ops: [] };
  const ok: string[] = [];
  await Promise.all(
    calendars.map(async (url) => {
      try {
        const res = await fetch(`${url}/digest`, {
          method: "POST",
          headers: {
            Accept: OTS_ACCEPT,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: digest,
          signal: AbortSignal.timeout(15_000),
        });
        if (!res.ok) return;
        merge(
          root,
          readTimestamp(
            new Reader(Buffer.from(await res.arrayBuffer())),
            digest,
          ),
        );
        ok.push(url);
      } catch {
        // A calendar being down is normal; the others carry the stamp.
      }
    }),
  );
  return ok.length >= minCalendars
    ? { proof: encodeOtsFile(root), calendars: ok }
    : null;
}

/**
 * Asks calendars to replace pending attestations with Bitcoin ones. Only
 * whitelisted calendars are contacted. Returns the new proof if anything changed.
 */
export async function upgradeProof(
  proof: Buffer,
  whitelist = CALENDAR_WHITELIST,
): Promise<Buffer | null> {
  const ts = decodeOtsFile(proof);
  let changed = false;

  async function walk(node: Timestamp): Promise<void> {
    for (const a of [...node.attestations]) {
      if (a.kind !== "pending" || !isWhitelistedCalendar(a.uri, whitelist))
        continue;
      try {
        const res = await fetch(
          `${a.uri}/timestamp/${node.msg.toString("hex")}`,
          {
            headers: { Accept: OTS_ACCEPT },
            signal: AbortSignal.timeout(15_000),
          },
        );
        if (!res.ok) continue; // 404 means still pending
        const upgraded = readTimestamp(
          new Reader(Buffer.from(await res.arrayBuffer())),
          node.msg,
        );
        const before = summarize(node).bitcoinHeights.length;
        merge(node, upgraded);
        if (summarize(node).bitcoinHeights.length > before) changed = true;
      } catch {
        // try again next round
      }
    }
    for (const { next } of node.ops) await walk(next);
  }

  await walk(ts);
  return changed ? encodeOtsFile(ts) : null;
}

export interface OtsSummary {
  digest: string;
  pendingCalendars: string[];
  bitcoinHeights: number[];
  /** Each Bitcoin attestation commits to this merkle root in the given block's header. */
  bitcoinCommitments: { height: number; merkleRootLE: string }[];
}

export function summarize(ts: Timestamp): OtsSummary {
  const out: OtsSummary = {
    digest: ts.msg.toString("hex"),
    pendingCalendars: [],
    bitcoinHeights: [],
    bitcoinCommitments: [],
  };
  const walk = (node: Timestamp) => {
    for (const a of node.attestations) {
      if (a.kind === "pending") out.pendingCalendars.push(a.uri);
      if (a.kind === "bitcoin") {
        out.bitcoinHeights.push(a.height);
        out.bitcoinCommitments.push({
          height: a.height,
          merkleRootLE: node.msg.toString("hex"),
        });
      }
    }
    node.ops.forEach((o) => walk(o.next));
  };
  walk(ts);
  return out;
}

export const summarizeOtsFile = (proof: Buffer) =>
  summarize(decodeOtsFile(proof));
