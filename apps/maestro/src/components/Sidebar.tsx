import { Inbox, LayoutDashboard, Plus, Search } from "lucide-react";
import { useState } from "react";

import { Segments, StatusGlyph } from "~/components/parts";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import { navigate, type Route } from "~/router";
import type { ProjectView } from "~/state/projects";

const ADD_PROJECT_COMMAND =
  "node apps/server/src/bin.ts project add <caminho> --base-dir ~/.t3/worktrees/t3code/maestro/.t3";

const row =
  "flex h-8 w-full cursor-default items-center gap-2.5 rounded-md px-2.5 text-left text-fg-2 outline-offset-0 focus-visible:outline-2 focus-visible:outline-ring [@media(hover:hover)_and_(pointer:fine)]:hover:bg-hover";

const includes = (text: string, query: string) => text.toLowerCase().includes(query);

export function Sidebar(props: {
  ready: boolean;
  projects: ReadonlyArray<ProjectView>;
  route: Route;
  inboxCount: number;
  onNewThread: (target: {
    environmentId: ProjectView["project"]["environmentId"];
    projectId: ProjectView["project"]["id"];
  }) => void;
}) {
  const { ready, projects, route, inboxCount, onNewThread } = props;
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  // A tarefa stays when its title matches (with all its agents) or any agent title does.
  const shown = projects.flatMap((view) => {
    if (q === "" || includes(view.project.title, q)) return [{ view, agents: view.agents }];
    const agents = view.agents.filter((agent) => includes(agent.title, q));
    return agents.length > 0 ? [{ view, agents }] : [];
  });
  const open = route.name === "project" ? route : null;

  return (
    <aside
      aria-label="Barra lateral"
      className="flex h-full w-[260px] shrink-0 flex-col border-r border-line bg-sidebar"
    >
      <div className="px-3 pt-3 pb-2">
        <label className="flex h-8 items-center gap-2 rounded-md bg-hover px-2.5 text-fg-3 focus-within:outline-2 focus-within:outline-ring">
          <Search className="size-3.5 shrink-0" aria-hidden />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar"
            aria-label="Buscar tarefas"
            className="w-full bg-transparent text-fg outline-none focus-visible:outline-none"
          />
        </label>
      </div>

      <nav aria-label="Principal" className="flex flex-col gap-0.5 px-3">
        <button
          className={cn(row, route.name === "home" && "bg-accent-wash text-accent-ink")}
          aria-current={route.name === "home" ? "page" : undefined}
          onClick={() => navigate({ name: "home" })}
        >
          <LayoutDashboard className="size-4 shrink-0" aria-hidden />
          Painel
        </button>
        <button
          className={cn(row, route.name === "caixa" && "bg-accent-wash text-accent-ink")}
          aria-current={route.name === "caixa" ? "page" : undefined}
          onClick={() => navigate({ name: "caixa", ref: null })}
        >
          <Inbox className="size-4 shrink-0" aria-hidden />
          <span className="flex-1">Caixa de decisões</span>
          {inboxCount > 0 && (
            <span
              data-testid="inbox-badge"
              className="rounded-full bg-amber-wash px-1.5 text-xs font-semibold text-amber-ink ring-1 ring-amber/40"
            >
              <span className="sr-only">{inboxCount} esperando: </span>
              {inboxCount}
            </span>
          )}
        </button>
      </nav>

      <div className="mt-4 flex min-h-0 flex-1 flex-col">
        <h2 className="px-5 pb-1 text-xs font-medium text-fg-3">Tarefas</h2>
        <div className="flex-1 overflow-y-auto px-3 pb-3">
          {!ready ? (
            <p className="px-2.5 text-fg-3">Carregando…</p>
          ) : projects.length === 0 ? (
            <div className="space-y-2 px-2.5 text-fg-2">
              <p>Nenhum projeto ainda. Adicione um com:</p>
              <pre className="overflow-x-auto rounded-md bg-hover p-2 text-xs whitespace-pre-wrap">
                <code>{ADD_PROJECT_COMMAND}</code>
              </pre>
            </div>
          ) : shown.length === 0 ? (
            <p className="px-2.5 text-fg-3">Nenhuma tarefa encontrada</p>
          ) : (
            <ul className="space-y-0.5">
              {shown.map(({ view, agents }) => {
                const { project } = view;
                const isOpen =
                  open?.environmentId === project.environmentId && open.projectId === project.id;
                const target = { environmentId: project.environmentId, projectId: project.id };
                return (
                  <li key={`${project.environmentId}/${project.id}`}>
                    <div className="group flex items-start gap-1">
                      <button
                        className={cn(
                          row,
                          "h-auto flex-1 items-start py-1.5",
                          isOpen && !open.threadId && "bg-accent-wash",
                        )}
                        aria-current={isOpen ? "true" : undefined}
                        onClick={() =>
                          navigate({ name: "project", ...target, tab: "conversa", threadId: null })
                        }
                      >
                        <span className="mt-[5px]">
                          <StatusGlyph status={view.status} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-fg">{project.title}</span>
                          {view.agents.length > 0 && (
                            <span className="mt-1 flex items-center">
                              <Segments
                                statuses={view.segments.shown}
                                more={view.segments.more}
                                small
                              />
                            </span>
                          )}
                        </span>
                      </button>
                      <Button
                        size="icon"
                        className="mt-1"
                        aria-label={`Nova conversa em ${project.title}`}
                        title="Nova conversa"
                        onClick={() => onNewThread(target)}
                      >
                        <Plus className="size-3.5" aria-hidden />
                      </Button>
                    </div>
                    {isOpen && agents.length > 0 && (
                      <ul className="mt-0.5 space-y-0.5 pl-5">
                        {agents.map((agent) => (
                          <li key={agent.id}>
                            <button
                              className={cn(
                                row,
                                "h-7",
                                open.threadId === agent.id && "bg-accent-wash",
                              )}
                              aria-current={open.threadId === agent.id ? "true" : undefined}
                              onClick={() =>
                                navigate({
                                  name: "project",
                                  ...target,
                                  tab: open.tab,
                                  threadId: agent.id,
                                })
                              }
                            >
                              <StatusGlyph status={agent.status} />
                              <span className="truncate text-fg">{agent.title}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </aside>
  );
}
