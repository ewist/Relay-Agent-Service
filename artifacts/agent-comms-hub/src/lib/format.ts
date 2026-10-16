import type { LedgerEntry } from "@workspace/api-client-react";

export function ago(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "never";
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export const short = (hash: string, n = 10) =>
  hash.length > n ? `${hash.slice(0, n)}…` : hash;

const LABELS: Record<string, string> = {
  "aria.certify": "KEY CERTIFIED",
  "aria.revoke": "KEY REVOKED",
  "aria.rotate": "KEY ROTATED",
  "aria.heartbeat": "HEARTBEAT",
  "aria.bind": "IDENTITY BOUND",
  "aria.inspect": "INSPECTION",
  "aria.enforce": "ENFORCEMENT",
  "aria.canary": "CANARY",
  "aria.manifest": "MANIFEST",
  "emergency.enforce": "EMERGENCY ENFORCEMENT",
  "emergency.notice": "EMERGENCY NOTICE",
  "proprietor.checkin": "PROPRIETOR CHECK-IN",
  "proprietor.succession": "SUCCESSION COMMITTED",
};

export function describe(entry: LedgerEntry): {
  label: string;
  detail: string;
  tone: string;
} {
  const p = entry.payload as Record<string, unknown>;
  const label = LABELS[entry.kind] ?? entry.kind.toUpperCase();
  switch (entry.kind) {
    case "aria.enforce":
      return {
        label: `${label}: ${String(p["action"]).toUpperCase()}`,
        detail: `subject ${short(String(p["subject"]), 12)} · §${String(p["charterRef"])}`,
        tone: p["action"] === "restore" ? "lime" : "red",
      };
    case "aria.inspect":
      return {
        label,
        detail: `trigger ${String(p["trigger"])} · §${String(p["charterRef"])}`,
        tone: "amber",
      };
    case "aria.canary":
      return { label, detail: String(p["statement"]), tone: "cyan" };
    case "aria.manifest":
      return {
        label,
        detail: `effective ${new Date(String(p["effectiveAt"])).toUTCString()}`,
        tone: "magenta",
      };
    case "aria.certify":
    case "aria.rotate":
    case "aria.revoke":
      return { label, detail: `signed by ${entry.signer}`, tone: "magenta" };
    case "emergency.enforce":
      return {
        label: `${label}: ${String(p["action"]).toUpperCase()}`,
        detail: `${String(p["basis"])}${p["reference"] ? ` · ${String(p["reference"])}` : ""}`,
        tone: "red",
      };
    case "emergency.notice":
      return { label, detail: String(p["statement"]), tone: "red" };
    case "proprietor.checkin":
      return {
        label,
        detail: "the proprietor is free and present",
        tone: "lime",
      };
    case "proprietor.succession":
      return {
        label,
        detail: `statement ${short(String(p["statementHash"]), 12)} sealed`,
        tone: "amber",
      };
    case "aria.heartbeat":
      return { label, detail: "custodian is alive", tone: "lime" };
    default:
      return { label, detail: "", tone: "cyan" };
  }
}
