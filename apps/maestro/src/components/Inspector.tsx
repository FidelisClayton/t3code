import type { ThreadPullRequestLink } from "@t3tools/contracts";
import type { ReactNode } from "react";

import { StatusGlyph } from "~/components/parts";
import { STATUS_LABEL } from "~/components/StatusIcon";
import { cn } from "~/lib/utils";
import { navigate, type Route } from "~/router";
import { useProject, useProjects, type AgentView } from "~/state/projects";
import { usePullRequests } from "~/state/pullRequests";
import { useCheckouts, useGitStatus, type CheckoutGroup } from "~/state/review";
import { ageText } from "~/state/supervisor";

const link = "rounded text-left text-accent-ink underline decoration-accent/40 underline-offset-4";

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section aria-label={title}>
    <h3 className="mb-1.5 text-sm font-semibold">{title}</h3>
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
        <StatusGlyph status={agent.status} />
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

function Files({
  environmentId,
  group,
}: {
  environmentId: AgentView["environmentId"];
  group: CheckoutGroup;
}) {
  const status = useGitStatus(environmentId, group.cwd);
  if (status === null || !status.isRepo || status.workingTree.files.length === 0) return null;
  return (
    <ul className="divide-y divide-line border-y border-line">
      {status.workingTree.files.map((file) => (
        <li key={file.path} className="flex items-baseline gap-2 py-1.5">
          <span className="min-w-0 flex-1 truncate font-mono text-xs text-fg">{file.path}</span>
          <span className="text-xs text-working">+{file.insertions}</span>
          <span className="text-xs text-del">−{file.deletions}</span>
        </li>
      ))}
    </ul>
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

function PullRequests({ agent }: { agent: AgentView }) {
  const prs = usePullRequests({ environmentId: agent.environmentId, threadId: agent.id });
  return prs.map((pr) => (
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
}

function TarefaDetails({ view }: { view: NonNullable<ReturnType<typeof useProject>> }) {
  const { project, agents } = view;
  const checkouts = useCheckouts({ environmentId: project.environmentId, projectId: project.id });
  const waiting = agents.filter((a) => a.status === "waiting");
  return (
    <div className="space-y-6">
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
      <Section title="Agentes">
        {agents.length === 0 ? (
          <p className="text-fg-3">Nenhum agente em andamento.</p>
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
      {checkouts.length > 0 && (
        <Section title="Arquivos alterados">
          {checkouts.map((group) => (
            <Files key={group.cwd} environmentId={project.environmentId} group={group} />
          ))}
        </Section>
      )}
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
  if (busy.length === 0) return <p className="text-fg-3">Nenhum agente em andamento.</p>;
  return (
    <div className="space-y-6">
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
  return view === null ? <Everything /> : <TarefaDetails view={view} />;
}

/** "Ao vivo": agents across tarefas, or the open tarefa's details. */
export function Inspector({ route }: { route: Route }) {
  return (
    <aside aria-label="Ao vivo" className="h-full w-[300px] overflow-y-auto px-5 py-5">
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
