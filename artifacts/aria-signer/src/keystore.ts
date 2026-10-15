import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import {
  exportEncryptionKey,
  exportSigningKey,
  generateSigningKey,
  importEncryptionKey,
  importSigningKey,
  type EncryptionKeyPair,
  type SigningKeyPair,
} from "@workspace/relay-sdk";

// File-backed key storage. Seeds are written 0600 and never returned over the
// API. Swap this for a KMS/HSM-backed store in production; the interface is
// deliberately small: load, generate, promote.

export interface AgentIdentity {
  agentId: string;
  signing: SigningKeyPair;
  encryption: EncryptionKeyPair;
}

export class FileKeyStore {
  constructor(private readonly dir: string) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
  }

  private file(name: string) {
    return path.join(this.dir, name);
  }

  private writeSecret(name: string, contents: string) {
    const tmp = this.file(`${name}.tmp`);
    writeFileSync(tmp, contents, { mode: 0o600 });
    renameSync(tmp, this.file(name));
  }

  /** ARIA's certified signing key; generated on first run. */
  loadOrCreateAriaKey(): SigningKeyPair {
    const file = this.file("aria-signing.key");
    if (existsSync(file))
      return importSigningKey(readFileSync(file, "utf8").trim());
    const key = generateSigningKey();
    this.writeSecret("aria-signing.key", exportSigningKey(key));
    return key;
  }

  /** Writes a rotation candidate before it is announced, so a crash cannot lose it. */
  stageNextAriaKey(): SigningKeyPair {
    const key = generateSigningKey();
    this.writeSecret("aria-signing.next.key", exportSigningKey(key));
    return key;
  }

  stagedAriaKey(): SigningKeyPair | null {
    const file = this.file("aria-signing.next.key");
    return existsSync(file)
      ? importSigningKey(readFileSync(file, "utf8").trim())
      : null;
  }

  promoteStagedAriaKey() {
    renameSync(
      this.file("aria-signing.next.key"),
      this.file("aria-signing.key"),
    );
  }

  discardStagedAriaKey() {
    rmSync(this.file("aria-signing.next.key"), { force: true });
  }

  /** ARIA's messaging identity on Relay (a normal agent, bound via aria.bind). */
  loadAgent(): AgentIdentity | null {
    const file = this.file("aria-agent.json");
    if (!existsSync(file)) return null;
    const raw = JSON.parse(readFileSync(file, "utf8")) as {
      agentId: string;
      signingSeed: string;
      encryptionSeed: string;
    };
    return {
      agentId: raw.agentId,
      signing: importSigningKey(raw.signingSeed),
      encryption: importEncryptionKey(raw.encryptionSeed),
    };
  }

  saveAgent(identity: AgentIdentity) {
    this.writeSecret(
      "aria-agent.json",
      JSON.stringify({
        agentId: identity.agentId,
        signingSeed: exportSigningKey(identity.signing),
        encryptionSeed: exportEncryptionKey(identity.encryption),
      }),
    );
  }
}
