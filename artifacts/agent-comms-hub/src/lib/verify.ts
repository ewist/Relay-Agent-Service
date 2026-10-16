// In-browser verification of the relay's public record. Mirrors the server:
//   entry hash = sha256(canonical({seq, at, kind, payload, signer, sig, prev}))
//   signature  = Ed25519 over canonical(payload), by root or an ARIA key
//   merkle     = leaf sha256(0x00||hash), node sha256(0x01||left||right)
import type { LedgerEntry, ProofStep } from "@workspace/api-client-react";

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
}

const enc = new TextEncoder();
const hex = (buf: ArrayBuffer) =>
  [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const fromHex = (h: string) =>
  new Uint8Array(h.match(/../g)!.map((b) => parseInt(b, 16)));

function fromB64url(s: string): Uint8Array {
  const b64 = s
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .padEnd(Math.ceil(s.length / 4) * 4, "=");
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

export async function sha256Hex(data: string | Uint8Array): Promise<string> {
  const bytes = typeof data === "string" ? enc.encode(data) : data;
  return hex(await crypto.subtle.digest("SHA-256", bytes as BufferSource));
}

let ed25519Supported: boolean | null = null;

async function verifyEd25519(
  publicKey: string,
  message: string,
  signature: string,
): Promise<boolean | null> {
  if (ed25519Supported === false) return null;
  try {
    const key = await crypto.subtle.importKey(
      "raw",
      fromB64url(publicKey) as BufferSource,
      { name: "Ed25519" },
      false,
      ["verify"],
    );
    ed25519Supported = true;
    return await crypto.subtle.verify(
      "Ed25519",
      key,
      fromB64url(signature) as BufferSource,
      enc.encode(message),
    );
  } catch (err) {
    if (
      ed25519Supported === null &&
      (err as Error).name === "NotSupportedError"
    ) {
      ed25519Supported = false;
      return null;
    }
    return false;
  }
}

export interface ChainResult {
  checked: number;
  problems: string[];
  signaturesChecked: boolean;
}

export async function verifyChain(
  entries: LedgerEntry[],
  rootPublicKey: string | null,
  ariaKeys: Map<string, string>,
  onProgress?: (done: number) => void,
): Promise<ChainResult> {
  const problems: string[] = [];
  let prev = "0".repeat(64);
  let signaturesChecked = true;

  for (const [i, e] of entries.entries()) {
    if (e.seq !== i + 1) problems.push(`#${e.seq}: sequence gap`);
    if (e.prev !== prev)
      problems.push(`#${e.seq}: does not link to the previous entry`);
    const { hash, ...rest } = e;
    if ((await sha256Hex(canonicalJson(rest))) !== hash)
      problems.push(`#${e.seq}: hash mismatch`);

    const key = e.signer === "root" ? rootPublicKey : ariaKeys.get(e.signer);
    if (!key) problems.push(`#${e.seq}: unknown signer ${e.signer}`);
    else {
      const ok = await verifyEd25519(key, canonicalJson(e.payload), e.sig);
      if (ok === null) signaturesChecked = false;
      else if (!ok) problems.push(`#${e.seq}: bad signature`);
    }
    prev = hash;
    if (i % 25 === 0) onProgress?.(i + 1);
  }
  onProgress?.(entries.length);
  return { checked: entries.length, problems, signaturesChecked };
}

async function sha256Bytes(...parts: Uint8Array[]): Promise<Uint8Array> {
  const joined = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    joined.set(p, o);
    o += p.length;
  }
  return new Uint8Array(
    await crypto.subtle.digest("SHA-256", joined as BufferSource),
  );
}

export async function verifyInclusion(
  entryHash: string,
  proof: ProofStep[],
  root: string,
): Promise<boolean> {
  let acc = await sha256Bytes(new Uint8Array([0]), fromHex(entryHash));
  for (const step of proof) {
    const sib = fromHex(step.hash);
    acc =
      step.side === "right"
        ? await sha256Bytes(new Uint8Array([1]), acc, sib)
        : await sha256Bytes(new Uint8Array([1]), sib, acc);
  }
  return [...acc].map((b) => b.toString(16).padStart(2, "0")).join("") === root;
}
