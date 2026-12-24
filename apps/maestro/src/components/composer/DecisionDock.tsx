import type { ProviderApprovalOption } from "@t3tools/contracts/providerPolicy";
import type { RuntimeRequestId } from "@t3tools/contracts/baseSchemas";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";

import { ApprovalCard } from "~/components/ApprovalCard";
import { QuestionCard } from "~/components/QuestionCard";
import { Button } from "~/components/ui/button";
import type { CommandResult, ThreadRef } from "~/state/commands";
import type { PendingThreadRequests, PendingUserInputAnswer } from "~/state/thread";
import { dockRequestId, dockRequests } from "./decisions";

type ApprovalDecision = ProviderApprovalOption["decision"];

/**
 * Everything the agent waits on, above the composer: the first request in full, the rest one step
 * away. "Depois" only folds the dock here; a request that arrives later opens it again.
 */
export function DecisionDock(props: {
  pending: PendingThreadRequests;
  taskTitle?: string | undefined;
  /** The thread the requests belong to; without it the cards offer no reply draft. */
  threadRef?: ThreadRef | undefined;
  onApprove: (requestId: RuntimeRequestId, decision: ApprovalDecision) => Promise<CommandResult>;
  onAnswer: (
    requestId: RuntimeRequestId,
    answers: Record<string, PendingUserInputAnswer>,
  ) => Promise<CommandResult>;
}) {
  const { pending, taskTitle, threadRef, onApprove, onAnswer } = props;
  const requests = dockRequests(pending);
  const [index, setIndex] = useState(0);
  const [later, setLater] = useState<ReadonlySet<string>>(new Set());
  const open = requests[Math.min(index, requests.length - 1)];
  if (!open) return null;

  if (requests.every((request) => later.has(dockRequestId(request)))) {
    return (
      <button
        type="button"
        onClick={() => setLater(new Set())}
        className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-start text-xs text-amber-ink ring-1 ring-amber/40 outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring active:bg-selected [@media(hover:hover)_and_(pointer:fine)]:hover:bg-hover"
      >
        <span className="size-1.5 rounded-full bg-amber" aria-hidden />
        <span className="font-semibold">Precisa de você</span>
        <span className="text-fg-3 tabular-nums">
          {requests.length === 1 ? "1 pendente" : `${requests.length} pendentes`}
        </span>
        <span className="ms-auto text-fg-2">Mostrar</span>
      </button>
    );
  }

  const position = requests.indexOf(open);
  const total = requests.length;
  return (
    <section
      aria-label="Decisão pendente"
      className="flex max-h-[50dvh] flex-col gap-2.5 overflow-y-auto rounded-xl bg-surface px-3.5 py-3 ring-1 ring-amber/40"
    >
      <div className="flex min-w-0 items-center gap-2">
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-amber-wash px-2 py-0.5 text-xs font-semibold text-amber-ink">
          <span className="size-1.5 rounded-full bg-current" aria-hidden />
          {open.kind === "approval" ? "Aprovação" : "Precisa de você"}
        </span>
        {taskTitle ? <span className="min-w-0 truncate text-xs text-fg-3">{taskTitle}</span> : null}
        <span className="flex-1" />
        {total > 1 ? (
          <span className="inline-flex shrink-0 items-center text-xs text-fg-3 tabular-nums">
            <Button
              size="icon"
              className="size-6"
              aria-label="Anterior"
              disabled={position === 0}
              onClick={() => setIndex(position - 1)}
            >
              <ChevronLeft className="size-3.5" />
            </Button>
            <span>
              {position + 1} de {total}
            </span>
            <Button
              size="icon"
              className="size-6"
              aria-label="Próxima"
              disabled={position === total - 1}
              onClick={() => setIndex(position + 1)}
            >
              <ChevronRight className="size-3.5" />
            </Button>
          </span>
        ) : null}
        <Button
          className="shrink-0 text-xs"
          onClick={() => setLater(new Set(requests.map(dockRequestId)))}
        >
          Depois
        </Button>
      </div>
      {open.kind === "approval" ? (
        <ApprovalCard
          key={open.approval.requestId}
          variant="dock"
          approval={open.approval}
          onRespond={(decision) => onApprove(open.approval.requestId, decision)}
        />
      ) : (
        <QuestionCard
          key={open.input.requestId}
          variant="dock"
          threadRef={threadRef}
          request={open.input}
          onSubmit={(answers) => onAnswer(open.input.requestId, answers)}
        />
      )}
    </section>
  );
}
