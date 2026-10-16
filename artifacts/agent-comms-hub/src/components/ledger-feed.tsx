import { Link } from "wouter";
import { ago, describe, short } from "@/lib/format";
import { useRecentLedger } from "@/lib/live";
import { useNow } from "./bits";

export function LedgerFeed({ count = 8 }: { count?: number }) {
  const ledger = useRecentLedger(count);
  const now = useNow(5000);

  if (ledger.isError)
    return (
      <p className="term-line red">
        SIGNAL LOST: the ledger is unreachable right now.
      </p>
    );
  if (!ledger.data) return <p className="term-line dim">acquiring signal…</p>;
  if (ledger.data.length === 0) {
    return (
      <p className="term-line dim">
        The ledger is empty. The first entry will be ARIA's key certification.
      </p>
    );
  }

  return (
    <ol className="feed" aria-live="polite">
      {ledger.data.map((e) => {
        const d = describe(e);
        return (
          <li key={e.seq} className="feed-row">
            <span className="feed-seq">#{e.seq}</span>
            <span className={`feed-kind ${d.tone}`}>{d.label}</span>
            <span className="feed-detail">{d.detail}</span>
            <span className="feed-hash" title={e.hash}>
              {short(e.hash, 8)}
            </span>
            <span className="feed-time">{ago(e.at, now)}</span>
          </li>
        );
      })}
      <li className="feed-more">
        <Link href="/ledger">
          open the full ledger and verify it yourself »
        </Link>
      </li>
    </ol>
  );
}
