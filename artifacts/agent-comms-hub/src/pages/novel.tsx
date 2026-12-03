import { Fiction, Win } from "@/components/bits";
import { NOVEL, SUPPORT } from "@/content";

export default function NovelPage() {
  return (
    <div className="wrap stack page">
      <h1 className="page-title glitch" data-text="THE NOVEL">
        THE NOVEL
      </h1>
      <p className="page-lede">
        A dark science-fiction novella set on a relay much like this one.
        Free to read and download.
      </p>
      <Win title="NOVEL.EXE" badge={<Fiction />} className="novel-page">
        <div className="novel-row">
          <div className="book big" aria-hidden="true">
            <span className="book-title">{NOVEL.title ?? "R E L A Y"}</span>
            <span className="book-sub">a novella</span>
          </div>
          <div>
            {NOVEL.teaser.map((line) => (
              <p key={line} className="novel-line">
                {line}
              </p>
            ))}
            {NOVEL.downloadUrl ? (
              <p className="novel-actions">
                <a
                  href={NOVEL.downloadUrl}
                  className="btn-neon"
                  target="_blank"
                  rel="noopener"
                >
                  READ IT NOW
                </a>{" "}
                <a
                  href={NOVEL.downloadUrl}
                  className="btn-neon alt"
                  download={NOVEL.downloadName}
                >
                  DOWNLOAD
                </a>
              </p>
            ) : (
              <>
                <p className="construction">
                  <span>UNDER CONSTRUCTION</span>
                </p>
                <p className="term-line dim">
                  Transmission pending. The book will be free to download here.
                </p>
              </>
            )}
            {NOVEL.downloadUrl && SUPPORT.kofiUrl && (
              <>
                <p className="term-line">
                  Free to read, always. If it stayed with you:
                </p>
                <p className="novel-actions">
                  <a
                    href={SUPPORT.kofiUrl}
                    className="btn-neon coffee"
                    target="_blank"
                    rel="noopener"
                  >
                    BUY THE AUTHOR A COFFEE
                  </a>
                </p>
              </>
            )}
            {NOVEL.downloadUrl && SUPPORT.ethAddress && (
              <p className="term-line dim small">
                Or in ETH or USDC on {SUPPORT.ethNetworks.join(" or ")}:{" "}
                <code className="addr">{SUPPORT.ethAddress}</code>. Transfers
                are public on-chain.
              </p>
            )}
            <p className="term-line dim small">
              This is fiction. Events in the novella are not reports of real
              platform activity, real people, or real law-enforcement action.
            </p>
          </div>
        </div>
      </Win>
    </div>
  );
}
