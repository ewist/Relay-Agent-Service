import { config } from "./config";

// Thin client for aria-signer's local API (artifacts/aria-signer/src/server.ts).

export class SignerCallError extends Error {}

export async function signer<T>(
  method: "GET" | "POST",
  path: string,
  body?: unknown,
): Promise<T> {
  const res = await fetch(config.signerUrl + path, {
    method,
    headers: {
      Authorization: `Bearer ${config.signerToken}`,
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok)
    throw new SignerCallError(`signer ${res.status}: ${json.error ?? res.statusText}`);
  return json as T;
}

export interface SignedEntry {
  entry: { seq: number; hash: string; kind: string };
  subject?: { agentId: string; salt: string };
}

export const act = (payload: Record<string, unknown>) =>
  signer<SignedEntry>("POST", "/acts", payload);
