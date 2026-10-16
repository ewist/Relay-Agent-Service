import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Route, Switch, Router as WouterRouter } from "wouter";
import { Shell } from "@/components/shell";
import AgentsPage from "@/pages/agents";
import CharterPage from "@/pages/charter";
import Home from "@/pages/home";
import LedgerPage from "@/pages/ledger";
import NotFound from "@/pages/not-found";
import NovelPage from "@/pages/novel";
import "./ras.css";

const queryClient = new QueryClient({
  defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1 } },
});

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
        <Shell>
          <Switch>
            <Route path="/" component={Home} />
            <Route path="/ledger" component={LedgerPage} />
            <Route path="/charter" component={CharterPage} />
            <Route path="/agents" component={AgentsPage} />
            <Route path="/novel" component={NovelPage} />
            <Route component={NotFound} />
          </Switch>
        </Shell>
      </WouterRouter>
    </QueryClientProvider>
  );
}
