import {
  createPublicKey,
  timingSafeEqual,
  verify,
  type KeyObject,
} from "node:crypto";

export const b64url = {
  encode: (buf: Buffer | Uint8Array) => Buffer.from(buf).toString("base64url"),
  decode: (s: string) => Buffer.from(s, "base64url"),
};

export {
  agentIdFor,
  ariaKidFor,
  canonicalJson,
  sha256hex,
} from "@workspace/relay-sdk";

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
