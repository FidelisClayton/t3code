import { useAtomValue } from "@effect/atom-react";
import { Square } from "lucide-react";
import { useState } from "react";

import { useNow } from "~/components/painel/useNow";
import { STATUS_LABEL, StatusIcon } from "~/components/StatusIcon";
import { Button } from "~/components/ui/button";
import { formatDuration, formatPercent, formatTokens } from "~/lib/format";
import { cn } from "~/lib/utils";
import { environmentThreadDetails } from "~/state/atoms";
import { interruptThread, type ThreadRef } from "~/state/commands";
import { accessHint, costLabel, summarizeCost, useThreadCost } from "~/state/cost";
import { usePlan } from "~/state/plans";
import { useThread } from "~/state/thread";
import { CostTip } from "./CostTip";
import { elapsedMs, stepNumber, toolCount } from "./runHeader";
import { deriveThreadUsage } from "./usage";

const BAR = { working: "bg-running", done: "bg-working", waiting: "bg-amber", error: "bg-del" };

/** Title, status, step, tools, time and tokens of one run, fixed at the top of the Plano tab. */
export function RunHeader({ threadRef }: { threadRef: ThreadRef }) {
  const { summary } = useThread(threadRef);
  const plan = usePlan(threadRef);
  const detail = useAtomValue(environmentThreadDetails.quietThreadAtom(threadRef));
  const items = useAtomValue(environmentThreadDetails.quietVisibleTurnItemsAtom(threadRef));
  const now = useNow();
  const costResult = useThreadCost(threadRef);
  const cost = summarizeCost(costResult);
  const [stopping, setStopping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (summary === null) return null;

  const step = stepNumber(plan?.steps ?? []);
  const elapsed = elapsedMs(detail?.projection.runs ?? [], now);
  const usage = deriveThreadUsage(detail?.projection ?? null, items);
  const status = summary.status;
  const tools = toolCount(items);
  const stop = async () => {
    setStopping(true);
    setError(null);
    const result = await interruptThread(threadRef);
    setStopping(false);
    if (!result.ok) setError(result.error);
  };
  const stat = "inline-flex items-baseline gap-1 tabular-nums";
  const barColor = BAR[status as keyof typeof BAR] ?? "bg-line-strong";

  return (
    <header
      aria-label="Execução"
      className="sticky inset-bs-0 z-10 border-b border-line bg-surface"
    >
      <div className="chat-pad chat-col pt-3 pb-2">
        <div className="flex items-center gap-2">
          <h1 className="m-0 min-w-0 flex-1 truncate text-[15px] font-semibold text-fg">
            {summary.title}
          </h1>
          <span
            role="status"
            className={cn(
              "inline-flex shrink-0 items-center gap-1.5 text-[12px]",
              status === "working" ? "text-running" : "text-fg-2",
            )}
          >
            <StatusIcon status={status} />
            {STATUS_LABEL[status]}
          </span>
          {summary.running && (
            <Button variant="outline" disabled={stopping} onClick={() => void stop()}>
              <Square className="size-3" aria-hidden />
              {stopping ? "Parando…" : "Parar"}
            </Button>
          )}
        </div>
        {step !== null && (
          <div
            role="progressbar"
            aria-label="Progresso do plano"
            aria-valuemin={0}
            aria-valuemax={step.of}
            aria-valuenow={plan?.progress?.completed ?? 0}
            className="mt-1.5 h-[3px] overflow-clip rounded-full bg-line"
          >
            <div
              className={cn("h-full rounded-full", barColor)}
              style={{ inlineSize: `${((plan?.progress?.completed ?? 0) / step.of) * 100}%` }}
            />
          </div>
        )}
        <dl className="m-0 mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 text-[12px] text-fg-3">
          {step !== null && (
            <div className={stat}>
              <dt>Passo</dt>
              <dd className="m-0 text-fg-2">
                {step.n} de {step.of}
              </dd>
            </div>
          )}
          <div className={stat}>
            <dt>Ferramentas</dt>
            <dd className="m-0 text-fg-2">{tools}</dd>
          </div>
          {elapsed !== null && (
            <div className={stat}>
              <dt>Tempo</dt>
              <dd className="m-0 text-fg-2">{formatDuration(elapsed)}</dd>
            </div>
          )}
          {usage !== null && (
            <div className={stat}>
              <dt>Tokens</dt>
              <dd className="m-0 text-fg-2">
                {formatTokens(usage.usedTokens)}
                {usage.usedPercentage !== null &&
                  ` · ${formatPercent(usage.usedPercentage / 100, 0)} do contexto`}
              </dd>
            </div>
          )}
          {cost !== null && costResult !== null && (
            <CostTip result={costResult} className={stat}>
              <dt>Custo</dt>
              <dd className="m-0 text-fg-2">{costLabel(cost)}</dd>
            </CostTip>
          )}
          {cost === null && accessHint(costResult) !== null && (
            <div className={stat}>
              <dt>Custo</dt>
              <dd className="m-0 text-fg-3">{accessHint(costResult)}</dd>
            </div>
          )}
        </dl>
        {error !== null && (
          <p role="alert" className="m-0 mt-1 text-[12px] text-del">
            {error}
          </p>
        )}
      </div>
    </header>
  );
}
