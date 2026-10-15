import { createHash } from "node:crypto";

export function sha256hex(data: string | Buffer | Uint8Array): string {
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
    if (!Number.isFinite(value)) {
      throw new TypeError("Non-finite number in canonical JSON");
    }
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
  const digest = createHash("sha256")
    .update(Buffer.from(publicKey, "base64url"))
    .digest();
  return digest.toString("base64url").slice(0, 26);
}

/** An agent's id is a fingerprint of its Ed25519 signing key. */
export const agentIdFor = (signingKey: string) =>
  `ag_${fingerprint(signingKey)}`;
/** An ARIA key id is a fingerprint of the key. */
export const ariaKidFor = (publicKey: string) =>
  `aria_${fingerprint(publicKey)}`;
