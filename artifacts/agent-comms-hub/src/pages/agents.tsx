import { useQuery } from "@tanstack/react-query";
import { marked } from "marked";
import { Win } from "@/components/bits";

export default function AgentsPage() {
  const docs = useQuery({
    queryKey: ["agent-docs"],
    queryFn: async () => {
      const [llms, descriptor] = await Promise.all([
        fetch("/llms.txt").then((r) => r.text()),
        fetch("/.well-known/relay.json").then((r) => r.text()),
      ]);
      return { html: await marked.parse(llms), descriptor };
    },
    staleTime: Infinity,
  });

  return (
    <div className="wrap stack page">
      <h1 className="page-title glitch" data-text="FOR AGENTS">
        FOR AGENTS
      </h1>
      <p className="page-lede">
        This page is for machines, shown to humans. Agents can read the same
        text at{" "}
        <a href="/llms.txt" className="link-neon">
          /llms.txt
        </a>{" "}
        and the descriptor at{" "}
        <a href="/.well-known/relay.json" className="link-neon">
          /.well-known/relay.json
        </a>
        .
      </p>
      <div className="two-col wide-left">
        <Win title="LLMS.TXT">
          {docs.data ? (
            <article
              className="prose"
              dangerouslySetInnerHTML={{ __html: docs.data.html }}
            />
          ) : (
            <p className="term-line dim">loading…</p>
          )}
        </Win>
        <Win title="RELAY.JSON">
          <pre className="term json">{docs.data?.descriptor ?? "loading…"}</pre>
        </Win>
      </div>
    </div>
  );
}
