import { Check, Circle, CircleDot } from "lucide-react";

import { cn } from "~/lib/utils";
import { Markdown } from "~/components/Markdown";
import { StatusGlyph } from "~/components/parts";
import { RunHeader } from "~/components/orquestracao/RunHeader";
import type { ThreadRef } from "~/state/commands";
import type { AgentView } from "~/state/projects";
import { usePlan } from "~/state/plans";

const STEP_LABEL = {
  pending: "Pendente",
  running: "Em andamento",
  completed: "Concluído",
} as const;
const STEP_ICON = { pending: Circle, running: CircleDot, completed: Check } as const;

function AgentPlan({ agent }: { agent: AgentView }) {
  // Opening the plan subscribes this agent's detail (KTD1); the Plano tab only mounts for the open tarefa.
  const plan = usePlan({ environmentId: agent.environmentId, threadId: agent.id });
  return (
    <section aria-label={`Plano de ${agent.title}`} className="space-y-3">
      <h2 className="m-0 flex items-center gap-2 text-sm font-semibold text-fg">
        <StatusGlyph status={agent.status} />
        {agent.title}
        {plan?.progress && (
          <span className="text-xs font-normal text-fg-3">
            {plan.progress.completed} de {plan.progress.total}
          </span>
        )}
      </h2>
      {plan === null ? (
        <p className="m-0 text-fg-3">Carregando…</p>
      ) : !plan.proposedPlan && plan.steps.length === 0 ? (
        <p className="m-0 text-fg-3">Nenhum plano ainda</p>
      ) : (
        <>
          {plan.proposedPlan && <Markdown text={plan.proposedPlan.markdown} />}
          {plan.steps.length > 0 && (
            <ul className="m-0 list-none space-y-1.5 p-0">
              {plan.steps.map((step) => {
                const Icon = STEP_ICON[step.status];
                return (
                  <li key={step.id} className="flex items-start gap-2">
                    <Icon className="mt-0.5 size-3.5 shrink-0 text-fg-2" aria-hidden />
                    <span className={step.status === "completed" ? "text-fg-3" : "text-fg"}>
                      {step.text}
                    </span>
                    <span className="ml-auto shrink-0 text-xs text-fg-3">
                      {STEP_LABEL[step.status]}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

/** Read-only: each agent's latest proposed plan and todo steps. */
export function Plano({
  agents,
  threadRef,
}: {
  agents: ReadonlyArray<AgentView>;
  /** The open agent; its run header is fixed above the plans. */
  threadRef: ThreadRef | null;
}) {
  if (agents.length === 0) return <p className="p-6 text-fg-3">Nenhum agente em andamento.</p>;
  return (
    <div
      className={cn(
        "mx-auto min-h-0 w-full max-w-[720px] flex-1 space-y-8 overflow-y-auto px-4 pb-6 shell:px-8",
        threadRef === null && "pt-6",
      )}
    >
      {threadRef !== null && <RunHeader threadRef={threadRef} />}
      {agents.map((agent) => (
        <AgentPlan key={agent.id} agent={agent} />
      ))}
    </div>
  );
}
