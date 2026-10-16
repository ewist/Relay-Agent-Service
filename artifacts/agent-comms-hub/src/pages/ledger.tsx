import {
  getEntryProof,
  listLedger,
  type LedgerEntry,
} from "@workspace/api-client-react";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Live, Win } from "@/components/bits";
import { describe, short } from "@/lib/format";
import {
  fetchWholeLedger,
  useAriaKeys,
  useCheckpoints,
  useStats,
  useStatus,
} from "@/lib/live";
import { verifyChain, verifyInclusion, type ChainResult } from "@/lib/verify";

const PAGE = 25;

function Verifier() {
  const keys = useAriaKeys();
  const [state, setState] = useState<"idle" | "running" | "done" | "error">(
    "idle",
  );
  const [progress, setProgress] = useState("");
  const [result, setResult] = useState<ChainResult | null>(null);

  async function run() {
    if (!keys.data) return;
    setState("running");
    try {
      const entries = await fetchWholeLedger((n) =>
        setProgress(`downloaded ${n} entries`),
      );
      const ariaKeys = new Map<string, string>(
        keys.data.keys.map((k) => [k.kid, k.publicKey]),
      );
      if (keys.data.emergencyPublicKey)
        ariaKeys.set("emergency", keys.data.emergencyPublicKey);
      if (keys.data.proprietorPublicKey)
        ariaKeys.set("proprietor", keys.data.proprietorPublicKey);
      const r = await verifyChain(
        entries,
        keys.data.rootPublicKey,
        ariaKeys,
        (n) => setProgress(`checked ${n} / ${entries.length}`),
      );
      setResult(r);
      setState("done");
    } catch {
      setState("error");
    }
  }

  return (
    <Win title="VERIFY.EXE" className="verifier">
      <p>
        Don't take our word for it. This downloads the entire ledger and checks,
        here in your browser, that every entry links to the one before it and is
        signed by the root key or ARIA's certified key.
      </p>
      <button
        className="btn-neon"
        onClick={run}
        disabled={state === "running" || !keys.data}
      >
        {state === "running" ? "VERIFYING…" : "RUN VERIFICATION"}
      </button>
      {state === "running" && <p className="term-line dim">{progress}</p>}
      {state === "error" && (
        <p className="term-line red">
          Could not reach the relay to download the ledger.
        </p>
      )}
      {state === "done" && result && (
        <div className="verdict">
          {result.problems.length === 0 ? (
            <p className="term-line lime big">
              ✔ {result.checked} ENTRIES VERIFIED · CHAIN INTACT
              {result.signaturesChecked ? " · SIGNATURES VALID" : ""}
            </p>
          ) : (
            <>
              <p className="term-line red big">
                ✖ {result.problems.length} PROBLEM(S) FOUND
              </p>
              <ul className="problems">
                {result.problems.slice(0, 20).map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </>
          )}
          {!result.signaturesChecked && (
            <p className="term-line amber small">
              Your browser can't check Ed25519 signatures, so only the hash
              chain was verified.
            </p>
          )}
        </div>
      )}
    </Win>
  );
}

const EXPLORERS: Record<number, string> = {
  8453: "https://basescan.org",
  84532: "https://sepolia.basescan.org",
};

function Checkpoints() {
  const cps = useCheckpoints();
  const base = useStats().data?.anchoring.base ?? null;
  const explorer = base ? EXPLORERS[base.chainId] : undefined;
  return (
    <Win title="ANCHORS.DAT" badge={<Live />}>
      <p>
        Every hour, new entries are sealed into a checkpoint: one fingerprint (a
        Merkle root) that commits to all of them. That fingerprint is stamped
        onto Bitcoin through OpenTimestamps
        {base ? " and written to a contract on Base" : ""}. Once it confirms,
        the history it covers cannot be rewritten by anyone.
      </p>
      {!cps.data ? (
        <p className="term-line dim">acquiring signal…</p>
      ) : cps.data.length === 0 ? (
        <p className="term-line dim">No checkpoints sealed yet.</p>
      ) : (
        <div className="table-scroll">
          <table className="grid-table">
            <thead>
              <tr>
                <th>#</th>
                <th>entries</th>
                <th>merkle root</th>
                <th>bitcoin</th>
                {base && <th>base</th>}
                <th>proof</th>
              </tr>
            </thead>
            <tbody>
              {cps.data.map((c) => (
                <tr key={c.id}>
                  <td>{c.id}</td>
                  <td>
                    {c.fromSeq}–{c.toSeq}
                  </td>
                  <td title={c.root}>{short(c.root, 16)}</td>
                  <td
                    className={c.otsStatus === "confirmed" ? "lime" : "amber"}
                  >
                    {c.otsStatus === "confirmed"
                      ? `block ${c.otsBitcoinHeight}`
                      : c.otsStatus === "pending"
                        ? "pending (a few hours)"
                        : "queued"}
                  </td>
                  {base && (
                    <td className={c.baseBlock ? "lime" : "amber"}>
                      {c.baseBlock && c.baseTxHash ? (
                        explorer ? (
                          <a
                            href={`${explorer}/tx/${c.baseTxHash}`}
                            className="link-neon"
                            target="_blank"
                            rel="noreferrer"
                          >
                            block {c.baseBlock}
                          </a>
                        ) : (
                          `block ${c.baseBlock}`
                        )
                      ) : c.baseTxHash ? (
                        "sent"
                      ) : (
                        "queued"
                      )}
                    </td>
                  )}
                  <td>
                    {c.otsStatus !== "unsubmitted" ? (
                      <a
                        href={`/api/ledger/checkpoints/${c.id}/ots`}
                        className="link-neon"
                      >
                        .ots
                      </a>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="term-line dim small">
        Check a proof yourself with the official client:{" "}
        <code>ots info relay-checkpoint-….ots</code>
      </p>
      {base && (
        <p className="term-line dim small">
          Base contract{" "}
          {explorer ? (
            <a
              href={`${explorer}/address/${base.contract}`}
              className="link-neon"
              target="_blank"
              rel="noreferrer"
            >
              {short(base.contract, 12)}
            </a>
          ) : (
            <code>{short(base.contract, 12)}</code>
          )}
          : call <code>anchoredAt(0x&lt;root&gt;)</code> to see when any root
          landed.
        </p>
      )}
    </Win>
  );
}

function InclusionButton({ seq }: { seq: number }) {
  const [state, setState] = useState<"idle" | "ok" | "bad" | "none">("idle");
  async function check() {
    try {
      const p = await getEntryProof(seq);
      setState(
        (await verifyInclusion(p.entryHash, p.proof, p.checkpoint.root))
          ? "ok"
          : "bad",
      );
    } catch {
      setState("none");
    }
  }
  if (state === "ok") return <span className="lime">✔ in checkpoint</span>;
  if (state === "bad") return <span className="red">✖ proof failed</span>;
  if (state === "none") return <span className="dim">not sealed yet</span>;
  return (
    <button className="btn-mini" onClick={check}>
      prove
    </button>
  );
}

function Entries() {
  const status = useStatus();
  const head = status.data?.ledgerHead.seq ?? 0;
  const [page, setPage] = useState(0);
  const after = Math.max(0, head - PAGE * (page + 1));
  const limit = Math.min(PAGE, head - PAGE * page);
  const entries = useQuery({
    queryKey: ["ledger-page", head, page],
    queryFn: async (): Promise<LedgerEntry[]> =>
      (await listLedger({ after, limit })).reverse(),
    enabled: status.isSuccess && limit > 0,
  });
  const pages = Math.max(1, Math.ceil(head / PAGE));

  return (
    <Win title="LEDGER.LOG" badge={<Live />}>
      <p>
        Every inspection, enforcement and key event, newest first. Entries never
        name agents; enforcement refers to a salted fingerprint only the
        affected agent can open.
      </p>
      {head === 0 ? (
        <p className="term-line dim">
          {status.isError ? "SIGNAL LOST." : "The ledger is empty."}
        </p>
      ) : (
        <>
          <div className="table-scroll">
            <table className="grid-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>when (UTC)</th>
                  <th>act</th>
                  <th>detail</th>
                  <th>signer</th>
                  <th>hash</th>
                  <th>anchored</th>
                </tr>
              </thead>
              <tbody>
                {(entries.data ?? []).map((e) => {
                  const d = describe(e);
                  return (
                    <tr key={e.seq}>
                      <td>{e.seq}</td>
                      <td className="nowrap">
                        {new Date(e.at)
                          .toISOString()
                          .replace("T", " ")
                          .slice(0, 19)}
                      </td>
                      <td className={d.tone}>{d.label}</td>
                      <td>{d.detail}</td>
                      <td>
                        {e.signer.startsWith("aria_")
                          ? short(e.signer, 14)
                          : e.signer.toUpperCase()}
                      </td>
                      <td title={e.hash}>{short(e.hash, 10)}</td>
                      <td>
                        <InclusionButton seq={e.seq} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="pager">
            <button
              className="btn-mini"
              disabled={page === 0}
              onClick={() => setPage(page - 1)}
            >
              « newer
            </button>
            <span>
              page {page + 1} / {pages}
            </span>
            <button
              className="btn-mini"
              disabled={page + 1 >= pages}
              onClick={() => setPage(page + 1)}
            >
              older »
            </button>
          </div>
        </>
      )}
    </Win>
  );
}

export default function LedgerPage() {
  return (
    <div className="wrap stack page">
      <h1 className="page-title glitch" data-text="THE LEDGER">
        THE LEDGER
      </h1>
      <p className="page-lede">
        The public record of everything the custodian and the root key have
        done. Hash-chained, signed, anchored to Bitcoin.
      </p>
      <div className="two-col">
        <Verifier />
        <Checkpoints />
      </div>
      <Entries />
    </div>
  );
}
