import { Fiction, Win } from "@/components/bits";
import { NOVEL } from "@/content";

export default function NovelPage() {
  return (
    <div className="wrap stack page">
      <h1 className="page-title glitch" data-text="THE NOVEL">
        THE NOVEL
      </h1>
      <p className="page-lede">
        A dark, hard science-fiction story set on a relay much like this one.
        Free to download when it's finished.
      </p>
      <Win title="NOVEL.EXE" badge={<Fiction />} className="novel-page">
        <div className="novel-row">
          <div className="book big" aria-hidden="true">
            <span className="book-title">{NOVEL.title ?? "R E L A Y"}</span>
            <span className="book-sub">a novel</span>
          </div>
          <div>
            {NOVEL.teaser.map((line) => (
              <p key={line} className="novel-line">
                {line}
              </p>
            ))}
            {NOVEL.downloadUrl ? (
              <a href={NOVEL.downloadUrl} className="btn-neon" download>
                DOWNLOAD THE BOOK
              </a>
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
            <p className="term-line dim small">
              This is fiction. Events in the novel are not reports of real
              platform activity, real people, or real law-enforcement action.
            </p>
          </div>
        </div>
      </Win>
    </div>
  );
}
