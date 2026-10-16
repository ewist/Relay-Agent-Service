function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required`);
  return value;
}

export const config = {
  /** The aria-signer beside this session. It holds the keys; this server never does. */
  signerUrl: (process.env["ARIA_SIGNER_URL"] ?? "http://127.0.0.1:7070").replace(/\/$/, ""),
  signerToken: required("ARIA_SIGNER_TOKEN"),
  /** Public reads (status, ledger, charter) go straight to Relay. */
  relayUrl: required("RELAY_URL").replace(/\/$/, ""),
  /** Open case files (Charter §2.5: kept until the case is resolved). */
  dataDir: process.env["ARIA_MCP_DATA_DIR"] ?? "./data",
  /** The proprietor's agent id, for Section 4 escalations. */
  proprietorAgentId: process.env["ARIA_PROPRIETOR_AGENT_ID"] || null,
};
