import { Check, Circle, CircleDot } from "lucide-react";

import { Markdown } from "~/components/Markdown";
import { cn } from "~/lib/utils";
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
const STEP_COLOR = {
  pending: "text-fg-3",
  running: "text-running",
  completed: "text-working",
} as const;

function AgentPlan({ agent }: { agent: AgentView }) {
  // Opening the plan subscribes this agent's detail (KTD1); the Plano tab only mounts for the open tarefa.
  const plan = usePlan({ environmentId: agent.environmentId, threadId: agent.id });
  return (
    <section aria-label={`Plano de ${agent.title}`} className="flex flex-col gap-3">
      <h2 className="m-0 flex items-baseline gap-2 text-sm font-semibold text-fg">
        Plano
        {plan?.progress && (
          <span className="text-xs font-normal text-fg-3 tabular-nums">
            {plan.progress.completed} de {plan.progress.total}
          </span>
        )}
      </h2>
      {plan === null ? (
        <p className="m-0 text-fg-3">Carregando…</p>
      ) : !plan.proposedPlan && plan.steps.length === 0 ? (
        <div className="flex flex-col gap-1">
          <p className="m-0 text-fg-2">Nenhum plano ainda</p>
          <p className="m-0 max-w-[72ch] text-fg-3">
            O plano aparece quando o agente propõe um plano ou monta uma lista de passos.
          </p>
        </div>
      ) : (
        <>
          {plan.proposedPlan && <Markdown text={plan.proposedPlan.markdown} />}
          {plan.steps.length > 0 && (
            <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
              {plan.steps.map((step) => {
                const Icon = STEP_ICON[step.status];
                return (
                  <li key={step.id} className="flex items-start gap-2">
                    <Icon
                      className={cn("mt-[3px] size-3.5 shrink-0", STEP_COLOR[step.status])}
                      aria-hidden
                    />
                    <span
                      className={cn(
                        "min-w-0 [text-wrap:pretty]",
                        step.status === "completed" ? "text-fg-3" : "text-fg",
                      )}
                    >
                      {step.text}
                    </span>
                    <span className="ms-auto shrink-0 text-xs text-fg-3">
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

/** Read-only: the open agent's latest proposed plan and todo steps. The chips above switch agents. */
export function Plano({
  agents,
  threadRef,
}: {
  agents: ReadonlyArray<AgentView>;
  /** The open agent; its run header is fixed above the plan. */
  threadRef: ThreadRef | null;
}) {
  const agent = agents.find((a) => a.id === threadRef?.threadId) ?? agents[0];
  if (agent === undefined) {
    return <p className="chat-pad chat-col m-0 py-6 text-fg-3">Nenhum agente em andamento.</p>;
  }
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      {threadRef !== null && <RunHeader threadRef={threadRef} />}
      <div className="chat-pad chat-col py-6">
        <AgentPlan agent={agent} />
      </div>
    </div>
  );
}
