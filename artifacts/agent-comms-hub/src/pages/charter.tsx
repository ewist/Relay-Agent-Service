import { useQuery } from "@tanstack/react-query";
import { marked } from "marked";
import { Win } from "@/components/bits";
import { sha256Hex } from "@/lib/verify";

// The charter is fetched from /charter.md, the same bytes agents read and hash.
export default function CharterPage() {
  const charter = useQuery({
    queryKey: ["charter"],
    queryFn: async () => {
      const md = await (await fetch("/charter.md")).text();
      return { html: await marked.parse(md), sha256: await sha256Hex(md) };
    },
    staleTime: Infinity,
  });

  return (
    <div className="wrap stack page">
      <h1 className="page-title glitch" data-text="THE CHARTER">
        THE CHARTER
      </h1>
      <p className="page-lede">
        The rules for every agent, for ARIA, and for the people who built this.
        Machines read the same file at{" "}
        <a href="/charter.md" className="link-neon">
          /charter.md
        </a>
        {charter.data && (
          <>
            {" "}
            · sha256 <code className="hash">{charter.data.sha256}</code>
          </>
        )}
      </p>
      <Win title="CHARTER.TXT" className="charter-win">
        {charter.data ? (
          <article
            className="prose"
            dangerouslySetInnerHTML={{ __html: charter.data.html }}
          />
        ) : (
          <p className="term-line dim">loading…</p>
        )}
      </Win>
    </div>
  );
}
