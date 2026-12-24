import { ThreadId, type EnvironmentId, type ProjectId } from "@t3tools/contracts/baseSchemas";

import { FinalReport } from "~/components/orquestracao/FinalReport";
import { WORD } from "~/components/orquestracao/timeline";
import { StatusGlyph } from "~/components/parts";
import { formatDuration } from "~/lib/format";
import { findFinalReport } from "~/lib/maestroRelatorio";
import { cn } from "~/lib/utils";
import { navigate } from "~/router";
import { costLabel, summarizeCost, useThreadCost } from "~/state/cost";
import {
  useOrchestration,
  useOrchestrators,
  type NodeState,
  type OrchNode,
} from "~/state/orchestration";
import { useSupervisor } from "~/state/supervisor";
import { useThread } from "~/state/thread";

const GLYPH = {
  done: "done",
  working: "working",
  waiting: "waiting",
  failed: "error",
  queued: "idle",
} as const;

/** The Relatório tab: blockers, progress and parts of one orchestrator run, then its final report. */
export function Relatorio(props: {
  environmentId: EnvironmentId;
  projectId: ProjectId;
  /** The orchestrator the route names; the newest of the project when null or unknown. */
  orchestratorId: ThreadId | null;
}) {
  const { environmentId, projectId } = props;
  const orchestrators = useOrchestrators({ environmentId, projectId });
  const current = orchestrators.find((o) => o.id === props.orchestratorId) ?? orchestrators[0];
  if (current === undefined) return null;
  return (
    <Run
      key={current.id}
      environmentId={environmentId}
      projectId={projectId}
      orchestratorId={current.id}
    />
  );
}

function Run({
  environmentId,
  projectId,
  orchestratorId,
}: {
  environmentId: EnvironmentId;
  projectId: ProjectId;
  orchestratorId: ThreadId;
}) {
  const view = useOrchestration(environmentId, orchestratorId);
  const supervisor = useSupervisor();
  const { rows } = useThread({ environmentId, threadId: orchestratorId });
  const cost = summarizeCost(useThreadCost({ environmentId, threadId: orchestratorId }));
  if (view === null) return null;

  const root = view.nodes.find((n) => n.kind === "orchestrator");
  const parts = view.nodes.filter((n) => n.depth === 1 && n.kind !== "native-group");
  const done = parts.filter((n) => n.state === "done").length;
  const blockers = parts.filter((n) => n.state === "waiting" || n.state === "failed");
  const report = findFinalReport(
    rows.flatMap((row) => (row.item.type === "assistant_message" ? [row.item.text] : [])),
  );

  const open = (node: OrchNode) => {
    if (node.threadId === null) return;
    const threadId = ThreadId.make(node.threadId);
    if (node.state === "waiting") navigate({ name: "caixa", ref: { environmentId, threadId } });
    else navigate({ name: "project", environmentId, projectId, tab: "conversa", threadId });
  };
  const summaryOf = (node: OrchNode) =>
    supervisor.summaries[`part:${node.id}`]?.text.trim() || node.line;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto scrollbar-gutter-both px-4 py-4 shell:px-8">
      <div className="mx-auto flex w-full max-w-[720px] flex-col gap-4">
        {blockers.length > 0 && (
          <section aria-label="Bloqueios" className="flex flex-col gap-1.5">
            <h2 className="m-0 text-[12px] font-medium text-amber-ink">Bloqueios</h2>
            <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
              {blockers.map((node) => (
                <li key={node.id}>
                  <PartRow node={node} text={node.line} onOpen={open} blocker />
                </li>
              ))}
            </ul>
          </section>
        )}
        <section aria-label="Objetivo" className="flex flex-col gap-1.5">
          <h2 className="m-0 text-[12px] font-medium text-fg-3">Objetivo</h2>
          <p className="m-0 text-[15px] font-semibold text-fg">{root?.title}</p>
          {root !== undefined && <p className="m-0 text-[12px] text-fg-3">{WORD[root.state]}</p>}
          {parts.length > 0 && (
            <>
              <p className="m-0 text-[12px] text-fg-2 tabular-nums">
                {done} de {parts.length} prontas
              </p>
              <div
                role="progressbar"
                aria-label="Partes prontas"
                aria-valuemin={0}
                aria-valuemax={parts.length}
                aria-valuenow={done}
                className="h-[3px] overflow-clip rounded-full bg-line"
              >
                <div
                  className="h-full rounded-full bg-working"
                  style={{ inlineSize: `${(done / parts.length) * 100}%` }}
                />
              </div>
            </>
          )}
        </section>
        <section aria-label="Partes" className="flex flex-col gap-1.5">
          <h2 className="m-0 text-[12px] font-medium text-fg-3">Partes</h2>
          {parts.length === 0 ? (
            <p className="m-0 text-fg-3">O orquestrador ainda não delegou nenhuma parte.</p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
              {parts.map((node) => (
                <li key={node.id}>
                  <PartRow node={node} text={summaryOf(node)} onOpen={open} />
                </li>
              ))}
            </ul>
          )}
        </section>
        {report !== null && (
          <FinalReport
            report={report}
            footer={
              <span className="flex flex-wrap gap-x-4 tabular-nums">
                {cost !== null && <span>Custo {costLabel(cost)}</span>}
                {root?.durationMs != null && <span>Tempo {formatDuration(root.durationMs)}</span>}
              </span>
            }
          />
        )}
      </div>
    </div>
  );
}

function PartRow(props: {
  node: OrchNode;
  text: string;
  onOpen: (node: OrchNode) => void;
  blocker?: boolean;
}) {
  const { node } = props;
  const state: NodeState = node.state;
  const body = (
    <>
      <span className="flex items-center gap-2">
        <StatusGlyph status={GLYPH[state]} />
        <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">{node.title}</span>
        <span className="shrink-0 text-[12px] text-fg-3">{WORD[state]}</span>
        {node.durationMs !== null && (
          <span className="shrink-0 text-[12px] text-fg-3 tabular-nums">
            {formatDuration(node.durationMs)}
          </span>
        )}
      </span>
      <span className="mt-0.5 block text-[12px] text-fg-2">{props.text}</span>
    </>
  );
  const cls = cn(
    "block w-full rounded-lg px-2.5 py-2 text-left ring-1",
    props.blocker && state === "waiting"
      ? "bg-amber-wash ring-amber/50"
      : state === "failed"
        ? "ring-del/40"
        : "bg-surface ring-line-strong",
  );
  return node.threadId === null ? (
    <div className={cls}>{body}</div>
  ) : (
    <button
      type="button"
      onClick={() => props.onOpen(node)}
      aria-label={`${node.title}, ${WORD[state]}. ${state === "waiting" ? "Abrir o pedido na Caixa" : "Abrir a conversa"}`}
      className={cn(
        cls,
        "cursor-default outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring [@media(hover:hover)_and_(pointer:fine)]:hover:ring-fg-3",
      )}
    >
      {body}
    </button>
  );
}
