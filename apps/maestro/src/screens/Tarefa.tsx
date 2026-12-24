import type { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { Plus } from "lucide-react";
import { useEffect, useState } from "react";

import { Composer } from "~/components/Composer";
import { StatusGlyph } from "~/components/parts";
import { STATUS_LABEL } from "~/components/StatusIcon";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import { navigate, type Tab } from "~/router";
import { Conversa } from "~/screens/Conversa";
import { Orquestracao } from "~/screens/Orquestracao";
import { NewThread } from "~/screens/NewThread";
import { Plano } from "~/screens/Plano";
import { Relatorio } from "~/screens/Relatorio";
import { Revisao } from "~/screens/Revisao";
import { sendMessage } from "~/state/commands";
import { useOrchestrators, useSubagentTitle } from "~/state/orchestration";
import { MAX_SEGMENTS, useProject, type AgentView } from "~/state/projects";
import { useSidebar } from "~/state/shell";
import { useThread, type ThreadRef } from "~/state/thread";
import "./Tarefa.css";

const TAB_LABEL: Record<Tab, string> = {
  relatorio: "Relatório",
  conversa: "Conversa",
  plano: "Plano",
  revisao: "Revisão",
  orquestracao: "Orquestração",
};
const RECENT_AGENTS = 5;

const chip =
  "inline-flex h-7 max-w-48 shrink-0 cursor-default items-center gap-1.5 rounded-md px-2 text-[13px] outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring [@media(hover:hover)_and_(pointer:fine)]:hover:bg-hover";

export function Tarefa(props: {
  environmentId: EnvironmentId;
  projectId: ProjectId;
  tab: Tab;
  threadId: ThreadId | null;
  /** The "Nova conversa" state of this route. */
  newThread: boolean;
  /** Opens "Nova conversa" on this route, like the sidebar's "+". */
  onNewThread: () => void;
  onThreadCreated: (ref: ThreadRef) => void;
  onCancelNewThread: () => void;
}) {
  const { environmentId, projectId, tab, threadId, newThread } = props;
  const view = useProject({ environmentId, projectId });
  const sidebar = useSidebar();
  const agents = view?.agents ?? [];
  const hasOrchestrator = useOrchestrators({ environmentId, projectId }).length > 0;
  const go = (next: ThreadId | null, options?: { replace?: boolean }) =>
    navigate({ name: "project", environmentId, projectId, tab, threadId: next }, options);

  // Agents come newest activity first, so the first is the most recently active one.
  const autoPick = !newThread && threadId === null ? (agents[0]?.id ?? null) : null;
  useEffect(() => {
    if (autoPick)
      navigate(
        { name: "project", environmentId, projectId, tab, threadId: autoPick },
        { replace: true },
      );
  }, [autoPick, environmentId, projectId, tab]);

  const projectTitle = view?.project.title ?? "…";
  const created = (ref: ThreadRef) => {
    props.onCancelNewThread();
    props.onThreadCreated(ref);
  };

  let body;
  if (newThread) {
    body = (
      <NewThread
        environmentId={environmentId}
        projectId={projectId}
        projectTitle={projectTitle}
        onCreated={created}
        onCancel={props.onCancelNewThread}
      />
    );
  } else if (tab === "plano") {
    body = <Plano agents={agents} threadRef={threadId ? { environmentId, threadId } : null} />;
  } else if (tab === "relatorio") {
    body = (
      <Relatorio environmentId={environmentId} projectId={projectId} orchestratorId={threadId} />
    );
  } else if (tab === "orquestracao") {
    body = (
      <Orquestracao environmentId={environmentId} projectId={projectId} orchestratorId={threadId} />
    );
  } else if (tab === "revisao") {
    body = <Revisao environmentId={environmentId} projectId={projectId} agentId={threadId} />;
  } else if (threadId) {
    body = <ThreadScreen key={threadId} threadRef={{ environmentId, threadId }} />;
  } else if (view !== null && agents.length === 0) {
    const recent =
      sidebar.projects
        .find((p) => p.project.environmentId === environmentId && p.project.id === projectId)
        ?.threads.slice(0, RECENT_AGENTS) ?? [];
    body = (
      <div className="mx-auto flex w-full max-w-[720px] flex-col items-start gap-4 p-6">
        <p className="m-0 text-fg">Nenhum agente em andamento</p>
        <Button variant="primary" onClick={() => props.onNewThread()}>
          Nova conversa
        </Button>
        {recent.length > 0 && (
          <ul className="m-0 flex w-full list-none flex-col gap-0.5 p-0">
            {recent.map((thread) => (
              <li key={thread.id}>
                <button
                  type="button"
                  className={cn(chip, "w-full max-w-none")}
                  onClick={() => go(thread.id)}
                >
                  <StatusGlyph status={thread.status} />
                  <span className="truncate">{thread.title}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  } else {
    body = null;
  }

  // The chat column and the rows above it share one measure; other tabs keep their own padding.
  const aligned = tab === "conversa" && !newThread;
  const pad = aligned ? "chat-pad" : "px-4";
  const col = aligned ? "chat-col" : "";

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className={cn(pad, "pt-2 pb-1")}>
        <div className={cn(col, "flex items-center gap-1")}>
          <div className="chip-scroller flex min-w-0 items-center gap-1 overflow-x-auto [scrollbar-width:none] *:shrink-0">
            {agents.slice(0, MAX_SEGMENTS).map((agent) => (
              <button
                key={agent.id}
                type="button"
                aria-current={!newThread && agent.id === threadId ? "true" : undefined}
                ref={
                  !newThread && agent.id === threadId
                    ? (el) => el?.scrollIntoView({ block: "nearest", inline: "nearest" })
                    : undefined
                }
                className={cn(chip, !newThread && agent.id === threadId && "bg-selected text-fg")}
                onClick={() => {
                  props.onCancelNewThread();
                  go(agent.id);
                }}
              >
                <StatusGlyph status={agent.status} />
                <span className="truncate">{agent.title}</span>
              </button>
            ))}
            {agents.length > MAX_SEGMENTS && (
              <MoreAgents
                agents={agents.slice(MAX_SEGMENTS)}
                onPick={(id) => {
                  props.onCancelNewThread();
                  go(id);
                }}
              />
            )}
            {tab === "conversa" &&
              !newThread &&
              threadId &&
              !agents.some((a) => a.id === threadId) && (
                <SubagentChip threadRef={{ environmentId, threadId }} />
              )}
          </div>
          <button
            type="button"
            aria-label="Nova conversa"
            className={cn(chip, "w-7 justify-center px-0")}
            onClick={() => props.onNewThread()}
          >
            <Plus className="size-4" aria-hidden />
          </button>
        </div>
      </div>
      <div className={cn(pad, "border-b border-line")}>
        <div role="tablist" aria-label="Tarefa" className={cn(col, "flex gap-4")}>
          {(hasOrchestrator
            ? (["relatorio", "conversa", "plano", "revisao", "orquestracao"] as const)
            : (["conversa", "plano", "revisao"] as const)
          ).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={!newThread && tab === t}
              onClick={() => {
                props.onCancelNewThread();
                navigate({ name: "project", environmentId, projectId, tab: t, threadId });
              }}
              className={cn(
                "-mb-px cursor-default border-b-2 py-1.5 text-[13px] font-medium outline-offset-2 active:text-fg",
                !newThread && tab === t
                  ? "border-accent text-fg"
                  : "border-transparent text-fg-3 [@media(hover:hover)_and_(pointer:fine)]:hover:text-fg",
              )}
            >
              {TAB_LABEL[t]}
            </button>
          ))}
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col">{body}</div>
    </div>
  );
}

/** Shown while a sub-agent's conversation is open: sub-agents are in no agent list. */
function SubagentChip({ threadRef }: { threadRef: ThreadRef }) {
  const title = useSubagentTitle(threadRef);
  if (title === null) return null;
  return (
    <span aria-current="true" className={cn(chip, "bg-selected text-fg")}>
      <span className="truncate">Sub-agente: {title}</span>
    </span>
  );
}

/** The "+N" chip: the agents past the cap, each with its status. */
function MoreAgents({
  agents,
  onPick,
}: {
  agents: ReadonlyArray<AgentView>;
  onPick: (id: ThreadId) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div
      className="relative"
      onKeyDown={(event) => {
        if (event.key === "Escape") setOpen(false);
      }}
    >
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        className={cn(chip, "text-fg-3")}
        onClick={() => setOpen(!open)}
      >
        +{agents.length}
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Outros agentes"
          className="absolute inset-bs-8 inset-s-0 z-10 flex min-w-56 flex-col gap-0.5 rounded-lg bg-popover p-1 shadow-pop ring-1 ring-line-strong"
        >
          {agents.map((agent) => (
            <button
              key={agent.id}
              type="button"
              role="menuitem"
              className={cn(chip, "w-full max-w-none")}
              onClick={() => {
                setOpen(false);
                onPick(agent.id);
              }}
            >
              <StatusGlyph status={agent.status} />
              <span className="min-w-0 flex-1 truncate text-left">{agent.title}</span>
              <span className="text-xs text-fg-3">{STATUS_LABEL[agent.status]}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ThreadScreen({ threadRef }: { threadRef: ThreadRef }) {
  const { pending } = useThread(threadRef);
  const blocked = pending.approvals.length > 0 || pending.userInputs.length > 0;
  return (
    <Conversa
      threadRef={threadRef}
      onGoHome={() => navigate({ name: "home" })}
      composer={
        <Composer
          onSubmit={(text) => sendMessage(threadRef, text)}
          threadRef={threadRef}
          blockedReason={blocked ? "Responda o cartão acima primeiro." : null}
          autoFocus
        />
      }
    />
  );
}
