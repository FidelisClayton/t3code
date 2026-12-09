import type { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts";
import { Plus } from "lucide-react";
import { useEffect, useState } from "react";

import { Composer } from "~/components/Composer";
import { StatusGlyph } from "~/components/parts";
import { STATUS_LABEL } from "~/components/StatusIcon";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import { navigate, type Tab } from "~/router";
import { Conversa } from "~/screens/Conversa";
import { NewThread } from "~/screens/NewThread";
import { Plano } from "~/screens/Plano";
import { Revisao } from "~/screens/Revisao";
import { sendMessage } from "~/state/commands";
import { MAX_SEGMENTS, useProject, type AgentView } from "~/state/projects";
import { useSidebar } from "~/state/shell";
import { useThread, type ThreadRef } from "~/state/thread";

const TAB_LABEL: Record<Tab, string> = { conversa: "Conversa", plano: "Plano", revisao: "Revisão" };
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
  onThreadCreated: (ref: ThreadRef) => void;
  onCancelNewThread: () => void;
}) {
  const { environmentId, projectId, tab, threadId } = props;
  const view = useProject({ environmentId, projectId });
  const sidebar = useSidebar();
  // The "+" chip opens the same state the sidebar's "+" does, without a change to the route.
  const [creating, setCreating] = useState(false);
  const newThread = props.newThread || creating;
  const agents = view?.agents ?? [];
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
    setCreating(false);
    props.onThreadCreated(ref);
  };
  const cancelled = () => {
    setCreating(false);
    props.onCancelNewThread();
  };

  let body;
  if (newThread) {
    body = (
      <NewThread
        environmentId={environmentId}
        projectId={projectId}
        projectTitle={projectTitle}
        onCreated={created}
        onCancel={cancelled}
      />
    );
  } else if (tab === "plano") {
    body = <Plano agents={agents} />;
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
        <Button variant="primary" onClick={() => setCreating(true)}>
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

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-1 px-4 pt-3">
        {agents.slice(0, MAX_SEGMENTS).map((agent) => (
          <button
            key={agent.id}
            type="button"
            aria-current={!newThread && agent.id === threadId ? "true" : undefined}
            className={cn(chip, !newThread && agent.id === threadId && "bg-selected text-fg")}
            onClick={() => {
              setCreating(false);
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
              setCreating(false);
              go(id);
            }}
          />
        )}
        <button
          type="button"
          aria-label="Nova conversa"
          className={cn(chip, "w-7 justify-center px-0")}
          onClick={() => setCreating(true)}
        >
          <Plus className="size-4" aria-hidden />
        </button>
      </div>
      <div role="tablist" aria-label="Tarefa" className="flex gap-4 border-b border-line px-4">
        {(["conversa", "plano", "revisao"] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => {
              setCreating(false);
              navigate({ name: "project", environmentId, projectId, tab: t, threadId });
            }}
            className={cn(
              "-mb-px cursor-default border-b-2 py-2 text-[13px] font-medium",
              tab === t ? "border-accent text-fg" : "border-transparent text-fg-3 hover:text-fg",
            )}
          >
            {TAB_LABEL[t]}
          </button>
        ))}
      </div>
      <div className="flex min-h-0 flex-1 flex-col">{body}</div>
    </div>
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
          className="absolute top-8 left-0 z-10 flex min-w-56 flex-col gap-0.5 rounded-lg bg-popover p-1 shadow-pop ring-1 ring-line-strong"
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
          blockedReason={blocked ? "Responda o cartão acima primeiro." : null}
          autoFocus
        />
      }
    />
  );
}
