import { readFileSync } from "node:fs";
import {
  RelayAgent,
  RelayError,
  ariaKidFor,
  makeAct,
  request,
  sha256hex,
  subjectFor,
  submitAct,
  parseReport,
  signB64,
  verifyB64,
  verifyReport,
  type LedgerEntry,
  type SigningKeyPair,
} from "@workspace/relay-sdk";
import { config } from "./config";
import type { FileKeyStore } from "./keystore";

export class SignerError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

// Acts ARIA may always sign. Everything else must be listed in the manifest
// currently in effect on Relay (Charter §6.5). Relay checks this too; the
// signer refuses first so nothing out of policy is ever signed.
const ALWAYS_ALLOWED = new Set(["aria.heartbeat"]);
const GATED = new Set([
  "aria.bind",
  "aria.inspect",
  "aria.enforce",
  "aria.canary",
]);
const RESERVED_FIELDS = ["at", "sig", "subject", "document"];

interface ManifestResponse {
  hash: string;
  document: { relay?: { acts?: string[] } };
}

export class AriaSigner {
  private key!: SigningKeyPair;
  private agent!: RelayAgent;
  private recentActs: number[] = [];
  private manifestCache: { at: number; acts: Set<string> } | null = null;

  constructor(private readonly keys: FileKeyStore) {}

  async init() {
    this.key = this.keys.loadOrCreateAriaKey();
    await this.recoverRotation();

    const stored = this.keys.loadAgent();
    if (stored) {
      this.agent = RelayAgent.restore(
        config.relayUrl,
        stored.agentId,
        stored.signing,
        stored.encryption,
      );
    } else {
      this.agent = await RelayAgent.register(config.relayUrl);
      this.keys.saveAgent({
        agentId: this.agent.id,
        signing: this.agent.signing,
        encryption: this.agent.encryption,
      });
    }
  }

  /** If a rotation was announced but not promoted before a crash, finish or discard it. */
  private async recoverRotation() {
    const staged = this.keys.stagedAriaKey();
    if (!staged) return;
    const chain = await request<{ currentKid: string | null }>(
      config.relayUrl,
      "GET",
      "/api/aria/keys",
    );
    if (chain.currentKid === ariaKidFor(staged.publicKey)) {
      this.keys.promoteStagedAriaKey();
      this.key = staged;
    } else {
      this.keys.discardStagedAriaKey();
    }
  }

  async identity() {
    const kid = ariaKidFor(this.key.publicKey);
    const chain = await request<{
      currentKid: string | null;
      keys: { kid: string; effectiveAt: string; revokedAt: string | null }[];
    }>(config.relayUrl, "GET", "/api/aria/keys");
    const mine = chain.keys.find((k) => k.kid === kid);
    return {
      kid,
      signingPublicKey: this.key.publicKey,
      agentId: this.agent.id,
      relay: {
        certified: Boolean(mine),
        current: chain.currentKid === kid,
        effectiveAt: mine?.effectiveAt ?? null,
        revokedAt: mine?.revokedAt ?? null,
      },
    };
  }

  private async manifestActs(): Promise<Set<string>> {
    if (this.manifestCache && Date.now() - this.manifestCache.at < 60_000) {
      return this.manifestCache.acts;
    }
    let acts = new Set<string>();
    try {
      const m = await request<ManifestResponse>(
        config.relayUrl,
        "GET",
        "/api/aria/manifest",
      );
      acts = new Set(m.document.relay?.acts ?? []);
    } catch (err) {
      if (!(err instanceof RelayError && err.status === 404)) throw err;
    }
    this.manifestCache = { at: Date.now(), acts };
    return acts;
  }

  private throttle() {
    const now = Date.now();
    this.recentActs = this.recentActs.filter((t) => now - t < 60_000);
    if (this.recentActs.length >= config.maxActsPerMinute) {
      throw new SignerError(429, "Signing rate limit reached");
    }
    this.recentActs.push(now);
  }

  private async submit(
    act: Parameters<typeof submitAct>[1],
  ): Promise<LedgerEntry> {
    try {
      return await submitAct(config.relayUrl, act);
    } catch (err) {
      if (err instanceof RelayError)
        throw new SignerError(err.status, `Relay refused: ${err.message}`);
      throw err;
    }
  }

  /** Signs and submits one act on ARIA's behalf. */
  async act(input: Record<string, unknown>) {
    const type = input["type"];
    if (typeof type !== "string")
      throw new SignerError(400, "type is required");
    if (!ALWAYS_ALLOWED.has(type) && !GATED.has(type)) {
      throw new SignerError(
        400,
        `The signer does not sign ${type} through /acts`,
      );
    }
    if (GATED.has(type) && !(await this.manifestActs()).has(type)) {
      throw new SignerError(
        403,
        `${type} is not in ARIA's capability manifest`,
      );
    }
    for (const field of RESERVED_FIELDS) {
      if (field in input)
        throw new SignerError(400, `${field} is set by the signer`);
    }
    this.throttle();

    const payload: Record<string, unknown> = { ...input };
    let opening: { agentId: string; salt: string } | undefined;

    if (type === "aria.bind" && payload["agentId"] === undefined) {
      payload["agentId"] = this.agent.id;
    }
    if (type === "aria.enforce") {
      // ARIA names the agent; the ledger only ever sees a salted commitment.
      const agentId = payload["agentId"];
      if (typeof agentId !== "string")
        throw new SignerError(400, "aria.enforce requires agentId");
      delete payload["agentId"];
      const subject = subjectFor(agentId);
      payload["subject"] = subject.commitment;
      opening = subject.opening;
    }

    const entry = await this.submit(
      makeAct(this.key, payload, { subject: opening }),
    );
    // The opening lets ARIA show the affected agent that the entry is about them.
    return opening ? { entry, subject: opening } : { entry };
  }

  /** Publishes the local manifest file as ARIA's capability manifest. */
  async publishManifest(effectiveAt?: string) {
    let document: string;
    try {
      document = readFileSync(config.manifestPath, "utf8");
      JSON.parse(document);
    } catch (err) {
      throw new SignerError(
        400,
        `Cannot read manifest at ${config.manifestPath}: ${(err as Error).message}`,
      );
    }
    this.throttle();
    const entry = await this.submit(
      makeAct(
        this.key,
        {
          type: "aria.manifest",
          manifestHash: sha256hex(document),
          effectiveAt: effectiveAt ?? new Date().toISOString(),
        },
        { document },
      ),
    );
    this.manifestCache = null;
    return { entry };
  }

  /** ARIA re-keys herself; the old key signs the new one (Charter §6.3). */
  async rotate() {
    this.throttle();
    const next = this.keys.stageNextAriaKey();
    try {
      const entry = await this.submit(
        makeAct(this.key, { type: "aria.rotate", publicKey: next.publicKey }),
      );
      this.keys.promoteStagedAriaKey();
      this.key = next;
      return { entry, kid: ariaKidFor(next.publicKey) };
    } catch (err) {
      this.keys.discardStagedAriaKey();
      throw err;
    }
  }

  async send(to: string, body: string) {
    try {
      return await this.agent.send(to, body);
    } catch (err) {
      if (err instanceof RelayError)
        throw new SignerError(err.status, `Relay refused: ${err.message}`);
      throw err;
    }
  }

  /**
   * Decrypts ARIA's inbox. Reports (Charter §3, T1) are recognised and their
   * messages checked against each sender's signature. Messages are deleted
   * from Relay once returned.
   */
  async receive() {
    const messages = await this.agent.receive();
    return Promise.all(
      messages.map(async (m) => {
        const report = m.verified ? parseReport(m.body) : null;
        if (!report) return m;
        const check = await verifyReport(config.relayUrl, report);
        return {
          ...m,
          report: {
            about: report.about,
            reason: report.reason,
            charterRef: report.charterRef ?? null,
            verified: check.verified,
            messages: report.messages.map((rm, i) => ({
              ...rm,
              verified: check.messages[i]?.verified ?? false,
            })),
          },
        };
      }),
    );
  }

  // ---------- custody handoff ----------
  // Only one host holds ARIA's key. Moving custody is a rotation from the
  // current holder to a key generated on the new host, so no private key is
  // ever copied, and the old key is dead the moment the new one takes over.

  /** On the receiving host: proves this signer holds the key it offers. */
  handoffOffer() {
    const kid = ariaKidFor(this.key.publicKey);
    return {
      publicKey: this.key.publicKey,
      kid,
      proof: signB64(
        this.key.privateKey,
        `RELAY-HANDOFF\n${this.key.publicKey}`,
      ),
    };
  }

  /** On the current holder: hands custody to the host that made `offer`. */
  async handoff(offer: Record<string, unknown>) {
    const { publicKey, proof } = offer;
    if (typeof publicKey !== "string" || typeof proof !== "string") {
      throw new SignerError(
        400,
        "publicKey and proof (from the new host's /handoff/offer) are required",
      );
    }
    if (!verifyB64(publicKey, `RELAY-HANDOFF\n${publicKey}`, proof)) {
      throw new SignerError(
        400,
        "Offer proof does not match its key; refusing to hand custody to a key nobody can prove they hold",
      );
    }
    if (publicKey === this.key.publicKey)
      throw new SignerError(400, "That is this signer's own key");
    this.throttle();
    const entry = await this.submit(
      makeAct(this.key, { type: "aria.rotate", publicKey }),
    );
    return {
      entry,
      newKid: ariaKidFor(publicKey),
      note: "This signer no longer holds custody.",
    };
  }
}
