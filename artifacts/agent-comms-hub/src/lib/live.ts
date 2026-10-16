import {
  getAriaKeys,
  getAriaManifest,
  getStats,
  getStatus,
  getSuccession,
  listCheckpoints,
  listLedger,
  type LedgerEntry,
} from "@workspace/api-client-react";
import { useQuery } from "@tanstack/react-query";

// Live data from the relay. Polling is gentle; everything here is public and
// aggregate or already anonymized at the source.

const POLL = 5_000;

export const useStats = () =>
  useQuery({
    queryKey: ["stats"],
    queryFn: () => getStats(),
    refetchInterval: POLL,
  });

export const useStatus = () =>
  useQuery({
    queryKey: ["status"],
    queryFn: () => getStatus(),
    refetchInterval: POLL,
  });

export const useSuccession = () =>
  useQuery({
    queryKey: ["succession"],
    queryFn: () => getSuccession(),
    refetchInterval: 60_000,
  });

export const useManifest = () =>
  useQuery({
    queryKey: ["manifest"],
    queryFn: () => getAriaManifest(),
    refetchInterval: 60_000,
    retry: false,
  });

export const useAriaKeys = () =>
  useQuery({
    queryKey: ["aria-keys"],
    queryFn: () => getAriaKeys(),
    refetchInterval: 60_000,
  });

export const useCheckpoints = (limit = 20) =>
  useQuery({
    queryKey: ["checkpoints", limit],
    queryFn: () => listCheckpoints({ limit }),
    refetchInterval: 30_000,
  });

/** The newest `count` entries, newest first. */
export function useRecentLedger(count: number) {
  const status = useStatus();
  const head = status.data?.ledgerHead.seq ?? 0;
  return useQuery({
    queryKey: ["ledger-recent", head, count],
    queryFn: async (): Promise<LedgerEntry[]> =>
      (
        await listLedger({ after: Math.max(0, head - count), limit: count })
      ).reverse(),
    enabled: status.isSuccess,
    placeholderData: (prev) => prev,
  });
}

/** Reads every ledger entry in order (for full verification). */
export async function fetchWholeLedger(
  onPage?: (n: number) => void,
): Promise<LedgerEntry[]> {
  const all: LedgerEntry[] = [];
  for (;;) {
    const page = await listLedger({ after: all.at(-1)?.seq ?? 0, limit: 500 });
    if (page.length === 0) return all;
    all.push(...page);
    onPage?.(all.length);
  }
}
