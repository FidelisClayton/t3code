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
import { StatusGlyph } from "~/components/parts";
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
      <header className="chat-pad">
        <div className="chat-col flex min-h-8 items-center gap-3 pt-1">
          {summary ? (
            <>
              <h2
                className="m-0 min-w-0 truncate text-sm font-medium"
                // oxlint-disable-next-line t3code/no-native-title-tooltip -- Maestro has no Tooltip component; the title only reveals text the row truncates
                title={summary.title}
              >
                {summary.title}
              </h2>
              <p className="m-0 flex shrink-0 items-center gap-1.5 text-xs text-fg-3">
                <StatusGlyph status={summary.status} />
                {STATUS_LABEL[summary.status]}
              </p>
            </>
          ) : (
            <h2 className="sr-only">Conversa</h2>
          )}
          {summary?.running && (
            <Button
              variant="outline"
              className="ms-auto"
              disabled={interrupting}
              onClick={() => void interrupt()}
            >
              <Square className="size-3.5" aria-hidden />
              Interromper
            </Button>
          )}
        </div>
      </header>
      {interruptError && summary?.running && (
        <p role="alert" className="chat-pad m-0 py-1.5 text-xs text-del">
          <span className="chat-col block">{interruptError}</span>
        </p>
      )}
      <MessageList
        threadRef={threadRef}
        rows={withReceipts(rows)}
        agentName={summary ? providerDisplayName(summary.providerInstanceId) : "Agente"}
      />
      {summary?.error && !hasErrorRow && (
        <p role="alert" className="chat-pad m-0 mb-2">
          <span className="chat-col block rounded-lg px-3 py-2 text-[13px] text-del ring-1 ring-del/40">
            {summary.error}
          </span>
        </p>
      )}
      <div className="chat-pad">
        <div className="chat-col flex flex-col gap-2 pb-2 empty:hidden">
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
      {composer}
    </div>
  );
}
