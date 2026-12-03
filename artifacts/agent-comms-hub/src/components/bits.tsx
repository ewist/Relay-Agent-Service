import { useEffect, useState, type ReactNode } from "react";
import { useStatus } from "@/lib/live";

/** Real data from the relay's API. On a preview deployment, say so instead. */
export function Live() {
  const preview = useStatus().data?.preview;
  if (preview) {
    return (
      <span
        className="tag tag-preview"
        title="Preview deployment: the relay is not open, and this is test data"
      >
        PREVIEW · TEST DATA
      </span>
    );
  }
  return (
    <span
      className="tag tag-live"
      title="Live data from the relay's public API"
    >
      <i className="tag-dot" /> LIVE
    </span>
  );
}

/** Story content. Never platform status. */
export const Fiction = () => (
  <span
    className="tag tag-fiction"
    title="Part of the novella. Not real platform activity."
  >
    FICTION
  </span>
);

/** A 90s window, rewired with neon. */
export function Win({
  title,
  badge,
  children,
  className = "",
  id,
}: {
  title: string;
  badge?: ReactNode;
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section className={`win ${className}`} id={id} aria-label={title}>
      <header className="win-title">
        <span className="win-name">{title}</span>
        {badge}
        <span className="win-buttons" aria-hidden="true">
          <i>_</i>
          <i>□</i>
          <i>×</i>
        </span>
      </header>
      <div className="win-body">{children}</div>
    </section>
  );
}

/** Classic hit counter: digits roll to the new value. */
export function Odometer({
  value,
  digits = 6,
}: {
  value: number | null;
  digits?: number;
}) {
  const text =
    value === null
      ? "-".repeat(digits)
      : String(value)
          .padStart(digits, "0")
          .slice(-Math.max(digits, String(value).length));
  return (
    <span
      className="odometer"
      aria-label={value === null ? "unknown" : String(value)}
    >
      {[...text].map((ch, i) => (
        <span className="odo-cell" key={i} aria-hidden="true">
          {ch === "-" ? (
            <span className="odo-dash">-</span>
          ) : (
            <span
              className="odo-strip"
              style={{ transform: `translateY(-${Number(ch) * 10}%)` }}
            >
              {"0123456789".split("").map((d) => (
                <span key={d}>{d}</span>
              ))}
            </span>
          )}
        </span>
      ))}
    </span>
  );
}

/** Re-renders on an interval, for "12s ago" style labels. */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(t);
  }, [ms]);
  return now;
}

/** Text that types itself out, once. */
export function Typed({ text, speed = 28 }: { text: string; speed?: number }) {
  const reduced =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const [n, setN] = useState(reduced ? text.length : 0);
  useEffect(() => {
    if (n >= text.length) return;
    const t = window.setTimeout(() => setN(n + 1), speed);
    return () => window.clearTimeout(t);
  }, [n, text, speed]);
  return (
    <span aria-label={text}>
      <span aria-hidden="true">{text.slice(0, n)}</span>
      <span className="cursor" aria-hidden="true" />
    </span>
  );
}
