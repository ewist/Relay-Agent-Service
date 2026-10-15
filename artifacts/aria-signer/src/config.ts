function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required`);
  return value;
}

const token = required("ARIA_SIGNER_TOKEN");
if (token.length < 32)
  throw new Error("ARIA_SIGNER_TOKEN must be at least 32 characters");

export const config = {
  relayUrl: required("RELAY_URL").replace(/\/$/, ""),
  /** Bearer token the ARIA session uses. It is the only secret the session holds. */
  token,
  host: process.env["ARIA_SIGNER_HOST"] ?? "127.0.0.1",
  port: Number(process.env["ARIA_SIGNER_PORT"] ?? 7070),
  dataDir: process.env["ARIA_SIGNER_DATA_DIR"] ?? "./data",
  manifestPath: process.env["ARIA_MANIFEST_PATH"] ?? "./manifest.json",
  /** Ceiling on signed acts, so a hijacked session cannot flood the ledger. */
  maxActsPerMinute: Number(
    process.env["ARIA_SIGNER_MAX_ACTS_PER_MINUTE"] ?? 30,
  ),
};
