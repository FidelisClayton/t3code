import { useAtomValue } from "@effect/atom-react";
import { isProviderNativeSubagentThread } from "@t3tools/contracts/orchestrationV2";
import { type ThreadPullRequestLink } from "@t3tools/contracts/threadPullRequest";
import type { ReactNode } from "react";

import { StatusGlyph } from "~/components/parts";
import { STATUS_LABEL } from "~/components/StatusIcon";
import { cn } from "~/lib/utils";
import { navigate, type Route } from "~/router";
import { environmentThreadShells } from "~/state/atoms";
import { agentNowLine, useProject, useProjects, type AgentView } from "~/state/projects";
import { usePullRequests } from "~/state/pullRequests";
import { latestActivityAt } from "~/state/shell";
import { resolveThreadStatus } from "~/state/status";
import { ageText } from "~/state/supervisor";

const link = "rounded text-left text-accent-ink underline decoration-accent/40 underline-offset-4";

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section aria-label={title}>
    <h3 className="mb-1.5 font-semibold">{title}</h3>
    {children}
  </section>
);

const openConversa = (agent: AgentView) =>
  navigate({
    name: "project",
    environmentId: agent.environmentId,
    projectId: agent.projectId,
    tab: "conversa",
    threadId: agent.id,
  });

const openCaixa = (agent: AgentView) =>
  navigate({
    name: "caixa",
    ref: { environmentId: agent.environmentId, threadId: agent.id },
  });

function AgentRow({
  agent,
  detail,
  onOpen,
}: {
  agent: AgentView;
  detail: string;
  onOpen: (agent: AgentView) => void;
}) {
  return (
    <li className="flex items-start gap-2.5 py-2">
      <span className="mt-[3px]">
        <StatusGlyph status={agent.status} decorative />
      </span>
      <button
        type="button"
        onClick={() => onOpen(agent)}
        className="min-w-0 flex-1 text-left outline-offset-2"
      >
        <span className={cn("block", agent.status === "waiting" ? "text-amber-ink" : "text-fg")}>
          {agent.title}
        </span>
        <span className="block text-xs text-fg-3">{detail}</span>
      </button>
    </li>
  );
}

const List = ({ children }: { children: ReactNode }) => (
  <ul className="divide-y divide-line border-y border-line">{children}</ul>
);

function PlanRow({ agent }: { agent: AgentView }) {
  const progress = agent.planProgress;
  return (
    <li className="py-2">
      <span className="block text-fg">{agent.title}</span>
      <span className="block text-xs text-fg-3">
        {progress ? `${progress.completed} de ${progress.total} passos` : "Sem lista de passos"}
        {progress?.current ? ` · ${progress.current}` : ""}
      </span>
    </li>
  );
}

const PR_STATE = { open: "Aberto", closed: "Fechado", merged: "Integrado" } as const;
const CHECKS = { passing: "Passando", failing: "Falhando", pending: "Em andamento" } as const;
const REVIEW: Record<string, string> = {
  approved: "Aprovado",
  "changes-requested": "Mudanças pedidas",
  "review-required": "Revisão pendente",
};

function prFacts(pr: ThreadPullRequestLink): Array<[string, string]> {
  const s = pr.snapshot;
  if (s === null) return [];
  const facts: Array<[string, string | null]> = [
    ["Estado", s.isDraft && s.state === "open" ? "Rascunho" : PR_STATE[s.state]],
    ["Verificações", s.checksState ? CHECKS[s.checksState] : null],
    ["Revisão", s.reviewDecision ? (REVIEW[s.reviewDecision] ?? null) : null],
    ["Arquivos", s.changedFiles === undefined ? null : String(s.changedFiles)],
  ];
  return facts.filter((f): f is [string, string] => f[1] !== null);
}

function PullRequests({ agent, titled }: { agent: AgentView; titled?: boolean }) {
  const prs = usePullRequests({ environmentId: agent.environmentId, threadId: agent.id });
  if (titled && prs.length === 0) return null;
  const list = prs.map((pr) => (
    <div key={pr.url} className="mb-3">
      <a href={pr.url} target="_blank" rel="noopener noreferrer" className={link}>
        #{pr.number} {pr.snapshot?.title ?? ""}
      </a>
      <dl className="mt-1 divide-y divide-line border-y border-line">
        {prFacts(pr).map(([k, v]) => (
          <div key={k} className="flex items-center justify-between gap-3 py-1.5">
            <dt className="text-fg-2">{k}</dt>
            <dd className="m-0 font-medium">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  ));
  return titled ? <Section title="Pull request">{list}</Section> : list;
}

/** Direct app-owned sub-agents of the open thread: waiting first, then working, newest first. */
function useSubagents(agent: AgentView): ReadonlyArray<AgentView> {
  // Not the navigation list: it leaves sub-agents out.
  const shells = useAtomValue(environmentThreadShells.quietThreadShellsAtom);
  return shells
    .filter(
      (s) =>
        s.environmentId === agent.environmentId &&
        s.archivedAt === null &&
        s.source.lineage.parentThreadId === agent.id &&
        s.source.lineage.relationshipToParent === "subagent" &&
        !isProviderNativeSubagentThread(s.source),
    )
    .map((s) => ({
      environmentId: s.environmentId,
      id: s.id,
      projectId: s.projectId,
      title: s.title,
      status: resolveThreadStatus(s),
      now: agentNowLine(s),
      nowSource: "computed" as const,
      nowAt: null,
      lastRunAt: s.latestRun?.completedAt ?? null,
      latestActivityAt: latestActivityAt(s),
      model: s.modelSelection.model,
      planProgress: s.planProgress ?? null,
    }))
    .toSorted((a, b) => {
      const rank = (v: AgentView) => (v.status === "waiting" ? 0 : v.status === "working" ? 1 : 2);
      return rank(a) - rank(b) || b.latestActivityAt.localeCompare(a.latestActivityAt);
    });
}

function ThreadDetails({ agent }: { agent: AgentView }) {
  const subagents = useSubagents(agent);
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-[15px] font-semibold">{agent.title}</h2>
        <p className="text-xs text-fg-3">
          {STATUS_LABEL[agent.status]} · {agent.model}
        </p>
        <p className="text-xs text-fg-3">
          {agent.nowSource === "supervisor" ? `${agent.now} · ${ageText(agent.nowAt!)}` : agent.now}
        </p>
      </div>
      {agent.status === "waiting" && (
        <Section title="Espera você">
          <List>
            <AgentRow
              agent={agent}
              detail={
                agent.nowSource === "supervisor"
                  ? `${agent.now} · ${ageText(agent.nowAt!)}`
                  : agent.now
              }
              onOpen={openCaixa}
            />
          </List>
        </Section>
      )}
      {subagents.length > 0 && (
        <Section title="Sub-agentes">
          <List>
            {subagents.map((a) => (
              <AgentRow
                key={a.id}
                agent={a}
                detail={`${STATUS_LABEL[a.status]} · ${a.now}`}
                onOpen={a.status === "waiting" ? openCaixa : openConversa}
              />
            ))}
          </List>
        </Section>
      )}
      <Section title="Plano">
        <ul className="divide-y divide-line border-y border-line">
          <PlanRow agent={agent} />
        </ul>
      </Section>
      <PullRequests agent={agent} titled />
    </div>
  );
}

function TarefaDetails({ view }: { view: NonNullable<ReturnType<typeof useProject>> }) {
  const { project, agents } = view;
  const waiting = agents.filter((a) => a.status === "waiting");
  return (
    <div className="flex flex-col gap-6">
      <h2 className="text-[15px] font-semibold">{project.title}</h2>
      {waiting.length > 0 && (
        <Section title="Espera você">
          <List>
            {waiting.map((a) => (
              <AgentRow
                key={a.id}
                agent={a}
                detail={a.nowSource === "supervisor" ? `${a.now} · ${ageText(a.nowAt!)}` : a.now}
                onOpen={openCaixa}
              />
            ))}
          </List>
        </Section>
      )}
      <Section title="Tarefas">
        {agents.length === 0 ? (
          <p className="text-fg-3">Nenhuma tarefa em andamento.</p>
        ) : (
          <List>
            {agents.map((a) => (
              <AgentRow
                key={a.id}
                agent={a}
                detail={`${a.model} · ${STATUS_LABEL[a.status]}`}
                onOpen={openConversa}
              />
            ))}
          </List>
        )}
      </Section>
      {agents.length > 0 && (
        <Section title="Plano">
          <ul className="divide-y divide-line border-y border-line">
            {agents.map((a) => (
              <PlanRow key={a.id} agent={a} />
            ))}
          </ul>
        </Section>
      )}
      {agents.length > 0 && (
        <Section title="Pull request">
          {agents.map((a) => (
            <PullRequests key={a.id} agent={a} />
          ))}
        </Section>
      )}
    </div>
  );
}

function Everything() {
  const { projects } = useProjects();
  const busy = projects.filter((p) => p.agents.length > 0);
  if (busy.length === 0) return <p className="text-fg-3">Nenhuma tarefa em andamento.</p>;
  return (
    <div className="flex flex-col gap-6">
      {busy.map(({ project, agents }) => (
        <Section key={`${project.environmentId}:${project.id}`} title={project.title}>
          <List>
            {agents.map((a) => (
              <AgentRow
                key={a.id}
                agent={a}
                detail={STATUS_LABEL[a.status]}
                onOpen={openConversa}
              />
            ))}
          </List>
        </Section>
      ))}
    </div>
  );
}

function Open({ route }: { route: Extract<Route, { name: "project" }> }) {
  const view = useProject(route);
  if (view === null) return <Everything />;
  const agent = route.threadId ? view.agents.find((a) => a.id === route.threadId) : undefined;
  return agent ? <ThreadDetails agent={agent} /> : <TarefaDetails view={view} />;
}

/** "Ao vivo": agents across tarefas, or the open tarefa's details. */
export function Inspector({ route, docked }: { route: Route; docked?: boolean }) {
  return (
    <aside
      aria-label="Ao vivo"
      // Docked, the panel keeps its 300px while its wrapper animates to 0; the border lives here so a closed panel leaves no line.
      className={cn(
        "overflow-y-auto px-5 py-6",
        docked ? "h-full w-[300px] border-s border-line" : "min-h-0 w-full flex-1",
      )}
    >
      {route.name === "project" ? (
        <Open route={route} />
      ) : (
        <>
          <h2 className="mb-4 text-[15px] font-semibold">Ao vivo</h2>
          <Everything />
        </>
      )}
    </aside>
  );
}
