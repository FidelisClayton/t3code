import { Square } from "lucide-react";
import { useState, type ReactNode } from "react";

import { DecisionDock } from "~/components/composer/DecisionDock";
import { withReceipts } from "~/components/composer/decisions";
import { QueuedSends } from "~/components/composer/QueuedSends";
import { useQueuedRuns } from "~/components/composer/useQueuedRuns";
import { MessageList } from "~/components/MessageList";
import { STATUS_LABEL } from "~/components/StatusIcon";
import { Button } from "~/components/ui/button";
import { interruptThread, respondToApproval, respondToUserInput } from "~/state/commands";
import { providerDisplayName } from "~/state/providers";
import { useMarkThreadSeen, useThread, type ThreadRef } from "~/state/thread";

export function Conversa({
  threadRef,
  composer,
  onGoHome,
}: {
  threadRef: ThreadRef;
  composer: ReactNode;
  onGoHome: () => void;
}) {
  const view = useThread(threadRef);
  useMarkThreadSeen(threadRef);
  const [interrupting, setInterrupting] = useState(false);
  const [interruptError, setInterruptError] = useState<string | null>(null);
  const queued = useQueuedRuns(threadRef);

  const interrupt = async () => {
    setInterrupting(true);
    setInterruptError(null);
    const result = await interruptThread(threadRef);
    setInterrupting(false);
    if (!result.ok) setInterruptError(result.error);
  };

  if (view.load === "loading") {
    return (
      <div className="p-6 text-sm text-fg-3">
        <p role="status" className="m-0">
          Carregando a conversa…
        </p>
        {view.error && (
          <p role="alert" className="m-0 mt-2 text-del">
            {view.error}
          </p>
        )}
      </div>
    );
  }
  if (view.load === "not-found") {
    return (
      <div className="flex flex-col items-start gap-3 p-6">
        <p className="m-0 text-sm">Esta conversa não existe mais.</p>
        <Button variant="outline" onClick={onGoHome}>
          Voltar ao início
        </Button>
      </div>
    );
  }

  const { summary, rows, pending } = view;
  const hasErrorRow = rows.some((row) => row.item.type === "error");

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex items-center gap-3 border-b border-line px-4 py-2.5">
        <div className="min-w-0 flex-1">
          <h1 className="m-0 truncate text-sm font-semibold">{summary?.title ?? "Conversa"}</h1>
          {summary && (
            <p className="m-0 text-xs text-fg-3">
              {providerDisplayName(summary.providerInstanceId)} · {STATUS_LABEL[summary.status]}
            </p>
          )}
        </div>
        {summary?.running && (
          <Button variant="outline" disabled={interrupting} onClick={() => void interrupt()}>
            <Square className="size-3.5" aria-hidden />
            Interromper
          </Button>
        )}
      </header>
      {interruptError && summary?.running && (
        <p role="alert" className="m-0 px-4 py-1.5 text-xs text-red-500">
          {interruptError}
        </p>
      )}
      <MessageList
        threadRef={threadRef}
        rows={withReceipts(rows)}
        agentName={summary ? providerDisplayName(summary.providerInstanceId) : "Agente"}
      />
      {summary?.error && !hasErrorRow && (
        <p
          role="alert"
          className="m-0 mx-4 mb-2 rounded-lg px-3 py-2 text-[13px] text-del ring-1 ring-del/40"
        >
          {summary.error}
        </p>
      )}
      <div className="px-8 shell:px-12">
        <div className="mx-auto flex w-full max-w-[720px] flex-col gap-2 pb-2 empty:hidden">
          <DecisionDock
            key={`${threadRef.environmentId}:${threadRef.threadId}`}
            pending={pending}
            threadRef={threadRef}
            taskTitle={summary?.title}
            onApprove={(requestId, decision) => respondToApproval(threadRef, requestId, decision)}
            onAnswer={(requestId, answers) => respondToUserInput(threadRef, requestId, answers)}
          />
          <QueuedSends runs={queued} />
        </div>
      </div>
      <div className="px-4 pb-4">{composer}</div>
    </div>
  );
}
