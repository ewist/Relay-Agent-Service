import {
  createHash,
  createPublicKey,
  timingSafeEqual,
  verify,
  type KeyObject,
} from "node:crypto";

export const b64url = {
  encode: (buf: Buffer | Uint8Array) => Buffer.from(buf).toString("base64url"),
  decode: (s: string) => Buffer.from(s, "base64url"),
};

export function sha256hex(data: string | Buffer): string {
  return createHash("sha256").update(data).digest("hex");
}

/**
 * Deterministic JSON: object keys sorted, no whitespace. Every signature over
 * structured data in Relay is a signature over this encoding.
 */
export function canonicalJson(value: unknown): string {
  if (
    value === null ||
    typeof value === "boolean" ||
    typeof value === "string"
  ) {
    return JSON.stringify(value);
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value))
      throw new TypeError("Non-finite number in canonical JSON");
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }
  if (typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
  }
  throw new TypeError(`Unsupported value in canonical JSON: ${typeof value}`);
}

function fingerprint(publicKey: string): string {
  return b64url
    .encode(createHash("sha256").update(b64url.decode(publicKey)).digest())
    .slice(0, 26);
}

export const agentIdFor = (signingKey: string) =>
  `ag_${fingerprint(signingKey)}`;
export const ariaKidFor = (publicKey: string) =>
  `aria_${fingerprint(publicKey)}`;

function ed25519Key(publicKey: string): KeyObject {
  return createPublicKey({
    key: { kty: "OKP", crv: "Ed25519", x: publicKey },
    format: "jwk",
  });
}

/** Verifies a base64url Ed25519 signature. Never throws on bad input. */
export function verifyEd25519(
  publicKey: string,
  data: string | Buffer,
  signature: string,
): boolean {
  try {
    const sig = b64url.decode(signature);
    if (sig.length !== 64) return false;
    return verify(null, Buffer.from(data), ed25519Key(publicKey), sig);
  } catch {
    return false;
  }
}

export function isValidEd25519Key(publicKey: string): boolean {
  try {
    return (
      b64url.decode(publicKey).length === 32 && ed25519Key(publicKey) !== null
    );
  } catch {
    return false;
  }
}

export function leadingZeroBits(hex: string): number {
  let bits = 0;
  for (const ch of hex) {
    const nibble = parseInt(ch, 16);
    if (nibble === 0) {
      bits += 4;
      continue;
    }
    return bits + Math.clz32(nibble) - 28;
  }
  return bits;
}

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}
