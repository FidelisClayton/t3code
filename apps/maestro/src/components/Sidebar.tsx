import { Popover } from "@base-ui/react/popover";
import {
  ChevronRight,
  CircleDot,
  Clock,
  FolderOpen,
  Inbox,
  LayoutDashboard,
  ListFilter,
  Plus,
  Search,
} from "lucide-react";
import { useState } from "react";

import { Segments, StatusGlyph } from "~/components/parts";
import { ProjectIcon } from "~/components/ProjectIcon";
import { STATUS_LABEL } from "~/components/StatusIcon";
import { Button } from "~/components/ui/button";
import { compareProjectTitles } from "~/lib/projectIdentity";
import { cn } from "~/lib/utils";
import { navigate, type Route } from "~/router";
import type { ProjectView } from "~/state/projects";
import {
  ACTIVITY_WINDOWS,
  activeFilterCount,
  applySidebarFilters,
  DEFAULT_FILTERS,
  filtersAgents,
  loadFilters,
  projectKey,
  saveFilters,
  type ActivityWindow,
  type SidebarFilters,
} from "~/state/sidebarFilters";
import type { ThreadStatus } from "~/state/status";

const ADD_PROJECT_COMMAND =
  "node apps/server/src/bin.ts project add <caminho> --base-dir ~/.t3/worktrees/t3code/maestro/.t3";

const row =
  "flex h-8 w-full cursor-default items-center gap-2.5 rounded-md px-2.5 text-left text-fg-2 outline-offset-0 focus-visible:outline-2 focus-visible:outline-ring [@media(hover:hover)_and_(pointer:fine)]:hover:bg-hover";

const includes = (text: string, query: string) => text.toLowerCase().includes(query);

const toggle = <T,>(list: ReadonlyArray<T>, item: T) =>
  list.includes(item) ? list.filter((x) => x !== item) : [...list, item];

const heading = "mb-1 px-1 text-sm font-medium text-fg-3";
const option =
  "flex h-8 cursor-default items-center gap-2 rounded-md px-1.5 text-sm text-fg-2 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-hover";
const quick =
  "rounded px-1 text-sm text-accent-ink outline-offset-0 focus-visible:outline-2 focus-visible:outline-ring";

const CATEGORIES = [
  { id: "projects", label: "Projetos", Icon: FolderOpen },
  { id: "status", label: "Status", Icon: CircleDot },
  { id: "activity", label: "Atividade", Icon: Clock },
] as const;

function FilterPopover(props: {
  projects: ReadonlyArray<ProjectView>;
  filters: SidebarFilters;
  onChange: (next: SidebarFilters) => void;
}) {
  const { projects, filters, onChange } = props;
  const count = activeFilterCount(filters);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]["id"]>("projects");
  const badges = {
    projects: filters.hiddenProjects.length || null,
    status: filters.statuses.length || null,
    activity: filters.activity !== "any" ? "•" : null,
  };
  const q = query.trim().toLowerCase();
  const visible = projects
    .filter((view) => q === "" || includes(view.project.title, q))
    .toSorted((a, b) => compareProjectTitles(a.project.title, b.project.title));
  const visibleKeys = new Set(visible.map(projectKey));
  return (
    <Popover.Root>
      <Popover.Trigger
        aria-label="Filtros"
        className="relative flex size-8 shrink-0 cursor-default items-center justify-center rounded-md text-fg-3 outline-offset-0 focus-visible:outline-2 focus-visible:outline-ring [@media(hover:hover)_and_(pointer:fine)]:hover:bg-hover"
      >
        <ListFilter className="size-3.5" aria-hidden />
        {count > 0 && (
          <span
            data-testid="filter-count"
            className="absolute -top-1 -right-1 rounded-full bg-accent-wash px-1 text-[10px] font-semibold text-accent-ink"
          >
            {count}
          </span>
        )}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner
          side="bottom"
          align="start"
          sideOffset={6}
          collisionPadding={8}
          className="z-50"
        >
          <Popover.Popup
            aria-label="Filtros"
            className="flex max-h-[460px] max-w-[calc(100vw-16px)] overflow-hidden rounded-lg bg-surface shadow-[var(--shadow-pop)] ring-1 ring-line"
          >
            <div className="flex w-[170px] shrink-0 flex-col justify-between bg-sidebar p-2">
              <div
                role="tablist"
                aria-orientation="vertical"
                aria-label="Categorias de filtro"
                className="space-y-0.5"
                onKeyDown={(e) => {
                  const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
                  if (step === 0) return;
                  e.preventDefault();
                  const i = CATEGORIES.findIndex((c) => c.id === category);
                  const next = CATEGORIES[(i + step + CATEGORIES.length) % CATEGORIES.length]!;
                  setCategory(next.id);
                  e.currentTarget.querySelector<HTMLElement>(`#filter-tab-${next.id}`)?.focus();
                }}
              >
                {CATEGORIES.map(({ id, label, Icon }) => {
                  const selected = id === category;
                  const badge = badges[id];
                  return (
                    <button
                      key={id}
                      id={`filter-tab-${id}`}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      aria-controls="filter-panel"
                      tabIndex={selected ? 0 : -1}
                      onClick={() => setCategory(id)}
                      className={cn(row, selected && "bg-hover text-fg")}
                    >
                      <Icon className="size-4 shrink-0" aria-hidden />
                      <span className="truncate">{label}</span>
                      {badge !== null && (
                        <span className="rounded-full bg-accent-wash px-1.5 text-[10px] font-semibold text-accent-ink">
                          {badge}
                        </span>
                      )}
                      {selected && <ChevronRight className="ml-auto size-4 shrink-0" aria-hidden />}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                className={cn(quick, "mt-2 px-1.5 py-1 text-left text-sm disabled:text-fg-3")}
                disabled={count === 0}
                onClick={() => onChange(DEFAULT_FILTERS)}
              >
                Limpar filtros
              </button>
            </div>
            <div
              role="tabpanel"
              id="filter-panel"
              aria-labelledby={`filter-tab-${category}`}
              className="flex min-h-0 w-[300px] flex-col p-3"
            >
              {category === "projects" && (
                <>
                  <div className="flex items-center justify-between px-1 pb-1">
                    <span className="text-sm font-medium text-fg-3">Mostrar projetos</span>
                    <span className="flex gap-1">
                      <button
                        type="button"
                        className={quick}
                        onClick={() =>
                          onChange({
                            ...filters,
                            hiddenProjects: filters.hiddenProjects.filter(
                              (k) => !visibleKeys.has(k),
                            ),
                          })
                        }
                      >
                        Todos
                      </button>
                      <button
                        type="button"
                        className={quick}
                        onClick={() =>
                          onChange({
                            ...filters,
                            hiddenProjects: [
                              ...new Set([...filters.hiddenProjects, ...visibleKeys]),
                            ],
                          })
                        }
                      >
                        Nenhum
                      </button>
                    </span>
                  </div>
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape" && query !== "") {
                        e.stopPropagation();
                        setQuery("");
                      }
                    }}
                    placeholder="Buscar projeto"
                    aria-label="Buscar projeto"
                    className="mb-1 h-8 w-full shrink-0 rounded-md bg-sidebar px-2 text-sm text-fg outline-offset-0 ring-1 ring-line placeholder:text-fg-3 focus-visible:outline-2 focus-visible:outline-ring"
                  />
                  <div className="min-h-0 overflow-y-auto">
                    {visible.map((view) => {
                      const key = projectKey(view);
                      return (
                        <label key={key} className={option}>
                          <input
                            type="checkbox"
                            className="size-4"
                            checked={!filters.hiddenProjects.includes(key)}
                            onChange={() =>
                              onChange({
                                ...filters,
                                hiddenProjects: toggle(filters.hiddenProjects, key),
                              })
                            }
                          />
                          <ProjectIcon project={view.project} />
                          <span className="truncate">{view.project.title}</span>
                        </label>
                      );
                    })}
                  </div>
                </>
              )}
              {category === "status" && (
                <>
                  <div className={heading}>Mostrar sessões com status</div>
                  {(Object.keys(STATUS_LABEL) as ThreadStatus[]).map((status) => (
                    <label key={status} className={option}>
                      <input
                        type="checkbox"
                        className="size-4"
                        checked={filters.statuses.includes(status)}
                        onChange={() =>
                          onChange({ ...filters, statuses: toggle(filters.statuses, status) })
                        }
                      />
                      {STATUS_LABEL[status]}
                    </label>
                  ))}
                </>
              )}
              {category === "activity" && (
                <>
                  <div className={heading}>Atividade recente</div>
                  {(Object.keys(ACTIVITY_WINDOWS) as ActivityWindow[]).map((id) => (
                    <label key={id} className={option}>
                      <input
                        type="radio"
                        className="size-4"
                        name="sidebar-activity"
                        checked={filters.activity === id}
                        onChange={() => onChange({ ...filters, activity: id })}
                      />
                      {ACTIVITY_WINDOWS[id].label}
                    </label>
                  ))}
                </>
              )}
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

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
  const [filters, setFilters] = useState(loadFilters);
  // shortcut: the activity window is measured from mount or the last filter change, not on a timer.
  const [now, setNow] = useState(Date.now);
  const changeFilters = (next: SidebarFilters) => {
    setFilters(next);
    setNow(Date.now());
    saveFilters(next);
  };
  const q = query.trim().toLowerCase();
  const narrowed = filtersAgents(filters);
  const filtered = activeFilterCount(filters) > 0;
  // A tarefa stays when its title matches (with all its agents) or any agent title does.
  const shown = applySidebarFilters(projects, filters, now).flatMap(({ view, agents }) => {
    if (q === "" || includes(view.project.title, q)) return [{ view, agents }];
    const matching = agents.filter((agent) => includes(agent.title, q));
    return matching.length > 0 ? [{ view, agents: matching }] : [];
  });
  const open = route.name === "project" ? route : null;

  return (
    <aside
      aria-label="Barra lateral"
      className="flex h-full w-[260px] shrink-0 flex-col border-r border-line bg-sidebar"
    >
      <div className="flex items-center gap-1 px-3 pt-3 pb-2">
        <label className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md bg-hover px-2.5 text-fg-3 focus-within:outline-2 focus-within:outline-ring">
          <Search className="size-3.5 shrink-0" aria-hidden />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar"
            aria-label="Buscar tarefas"
            className="w-full bg-transparent text-fg outline-none focus-visible:outline-none"
          />
        </label>
        <FilterPopover projects={projects} filters={filters} onChange={changeFilters} />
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
          ) : shown.length === 0 && filtered && q === "" ? (
            <div className="space-y-1 px-2.5 text-fg-3">
              <p>Nenhuma tarefa com esses filtros</p>
              <button
                type="button"
                className={cn(quick, "py-1 text-sm")}
                onClick={() => changeFilters(DEFAULT_FILTERS)}
              >
                Limpar filtros
              </button>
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
                    {(narrowed || isOpen) && agents.length > 0 && (
                      <ul className="mt-0.5 space-y-0.5 pl-5">
                        {agents.map((agent) => (
                          <li key={agent.id}>
                            <button
                              className={cn(
                                row,
                                "h-7",
                                open?.threadId === agent.id && "bg-accent-wash",
                              )}
                              aria-current={open?.threadId === agent.id ? "true" : undefined}
                              onClick={() =>
                                navigate({
                                  name: "project",
                                  ...target,
                                  tab: open?.tab ?? "conversa",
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
