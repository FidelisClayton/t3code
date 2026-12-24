// oxlint-disable effecttsgo/global-date -- A browser cache timestamp, outside an Effect runtime.
import type { ForkThreadCostResult } from "@t3tools/contracts/forkOrchestrationV2";
import { useEffect, useState } from "react";

import { formatUsd } from "~/lib/format";
import type { ThreadRef } from "./commands";
import { loadThreadCost } from "./fork";

const TTL_MS = 60_000;
const cache = new Map<
  string,
  { readonly at: number; readonly result: Promise<ForkThreadCostResult | null> }
>();

/** One server read per thread per minute: the server prices from its usage scan, which is slow when cold. */
export function loadCost(ref: ThreadRef): Promise<ForkThreadCostResult | null> {
  const key = `${ref.environmentId}\u0000${ref.threadId}`;
  const hit = cache.get(key);
  if (hit !== undefined && Date.now() - hit.at < TTL_MS) return hit.result;
  const result = loadThreadCost(ref.environmentId, { threadId: ref.threadId }).then((answer) => {
    if (!answer.ok) cache.delete(key);
    return answer.ok ? answer.value : null;
  });
  cache.set(key, { at: Date.now(), result });
  return result;
}

export interface CostSummary {
  /** Sum of the priced models. */
  readonly usd: number;
  /** Models with usage the server has no rate for. */
  readonly unpriced: ReadonlyArray<string>;
}

export function summarizeCost(result: ForkThreadCostResult | null): CostSummary | null {
  if (result === null || result.models.length === 0) return null;
  return {
    usd: result.models.reduce((sum, row) => sum + (row.costUsd ?? 0), 0),
    unpriced: result.models.filter((row) => row.costUsd === undefined).map((row) => row.model),
  };
}

const PROVIDER_NAMES: Readonly<Record<string, string>> = { claude: "Claude", codex: "Codex" };

/** Asks the user to allow the usage read the server needs; null when nothing is missing. */
export function accessHint(result: ForkThreadCostResult | null): string | null {
  const needed = result?.usageAccessNeeded ?? [];
  if (needed.length === 0) return null;
  const names = needed.map((provider) => PROVIDER_NAMES[provider] ?? provider).join(" e ");
  return `Permita o acesso ao uso do ${names} para ver o custo`;
}

/** "US$ 1,23", "sem preço" for unpriced models only, or both when a thread mixes them. */
export function costLabel(summary: CostSummary): string {
  if (summary.unpriced.length === 0) return formatUsd(summary.usd);
  return summary.usd > 0 ? `${formatUsd(summary.usd)} + sem preço` : "sem preço";
}

/** The thread's cost, read on mount; null while loading and when the server has none. */
export function useThreadCost(ref: ThreadRef): ForkThreadCostResult | null {
  const [state, setState] = useState<{
    readonly key: string;
    readonly result: ForkThreadCostResult | null;
  } | null>(null);
  const { environmentId, threadId } = ref;
  const key = `${environmentId}\u0000${threadId}`;
  useEffect(() => {
    let live = true;
    void loadCost({ environmentId, threadId }).then((result) => {
      if (live) setState({ key, result });
    });
    return () => {
      live = false;
    };
  }, [environmentId, threadId, key]);
  return state?.key === key ? state.result : null;
}
