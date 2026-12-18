// oxlint-disable effecttsgo/global-date -- UI code runs in React handlers and hooks, outside an Effect runtime.
import { Dialog } from "@base-ui/react/dialog";
import { Popover } from "@base-ui/react/popover";
import {
  ChevronRight,
  CircleDot,
  Clock,
  FolderOpen,
  Activity,
  CalendarClock,
  Gauge,
  Inbox,
  LayoutDashboard,
  ListFilter,
  Moon,
  Plus,
  Search,
  Settings,
  Sun,
} from "lucide-react";
import { useId, useState, type KeyboardEvent } from "react";

import { FocusControl } from "~/components/FocusControl";
import { Segments, StatusGlyph } from "~/components/parts";
import { ProjectIcon } from "~/components/ProjectIcon";
import { STATUS_LABEL } from "~/components/StatusIcon";
import { SideSheet } from "~/components/SideSheet";
import { Button } from "~/components/ui/button";
import { compareProjectTitles } from "~/lib/projectIdentity";
import { useTheme } from "~/lib/theme";
import { useNarrow } from "~/lib/useNarrow";
import { cn } from "~/lib/utils";
import { buildHash, navigate, type Route } from "~/router";
import type { AgentView, ProjectView } from "~/state/projects";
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

const MORE_ENTRIES = [
  { name: "uso", label: "Uso", Icon: Gauge },
  { name: "agendamentos", label: "Agendamentos", Icon: CalendarClock },
  { name: "atividade", label: "Atividade", Icon: Activity },
  { name: "config", label: "Configurações", Icon: Settings },
] as const;

const row =
  "flex h-8 pointer-coarse:h-11 w-full cursor-default items-center gap-2.5 rounded-md px-2.5 text-start text-fg-2 outline-offset-0 focus-visible:outline-2 focus-visible:outline-ring active:bg-selected [@media(hover:hover)_and_(pointer:fine)]:hover:bg-hover";

const RING_COLOR: Record<ThreadStatus, string> = {
  waiting: "var(--amber)",
  working: "var(--running)",
  error: "var(--del)",
  done: "var(--working)",
  idle: "var(--stopped)",
};

/** Plan progress as a static ring in the status color; without a plan, just the status glyph. */
export function TaskRing({
  status,
  plan,
}: {
  status: ThreadStatus;
  plan: AgentView["planProgress"];
}) {
  if (!plan || plan.total <= 0) return <StatusGlyph status={status} />;
  const done = Math.min(Math.max(plan.completed, 0), plan.total);
  const color = RING_COLOR[status];
  return (
    <svg
      width={14}
      height={14}
      viewBox="0 0 14 14"
      role="img"
      aria-label={`${STATUS_LABEL[status]}, ${done} de ${plan.total} passos`}
      className="shrink-0 -rotate-90"
    >
      <circle cx="7" cy="7" r="5.5" fill="none" stroke="var(--line-strong)" strokeWidth="1.8" />
      {done > 0 && (
        <circle
          cx="7"
          cy="7"
          r="5.5"
          fill="none"
          stroke={color}
          strokeWidth="1.8"
          strokeLinecap="round"
          pathLength={100}
          strokeDasharray={`${(done / plan.total) * 100} 100`}
        />
      )}
    </svg>
  );
}

/** The thread row body: ring, title and the one-line "now" under it. */
export function TaskRowBody({ agent }: { agent: AgentView }) {
  return (
    <>
      <span className="mt-[3px] flex w-3.5 shrink-0 justify-center">
        <TaskRing status={agent.status} plan={agent.planProgress} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-fg">{agent.title}</span>
        {agent.now !== "" && <span className="block truncate text-xs text-fg-3">{agent.now}</span>}
      </span>
    </>
  );
}

const includes = (text: string, query: string) => text.toLowerCase().includes(query);

const toggle = <T,>(list: ReadonlyArray<T>, item: T) =>
  list.includes(item) ? list.filter((x) => x !== item) : [...list, item];

const heading = "mbe-1 min-w-0 truncate px-1 text-[13px] font-medium text-fg-3";
const option =
  "flex h-8 cursor-default items-center gap-2 rounded-md px-1.5 text-[13px] text-fg-2 active:bg-selected [@media(hover:hover)_and_(pointer:fine)]:hover:bg-hover";
const quick =
  "h-6 shrink-0 whitespace-nowrap rounded px-1 text-[13px] text-accent-ink outline-offset-0 focus-visible:outline-2 focus-visible:outline-ring active:opacity-70 disabled:opacity-50 [@media(hover:hover)_and_(pointer:fine)]:hover:underline";
const hint = "mbs-2 px-1 text-xs text-fg-3";
const HINT = "Com este filtro, a barra lateral lista as tarefas em vez dos projetos.";
const triggerClass =
  "relative flex size-8 shrink-0 cursor-default items-center justify-center rounded-md text-fg-3 outline-offset-0 focus-visible:outline-2 focus-visible:outline-ring active:scale-[0.97] motion-safe:transition-transform motion-safe:duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-hover";

const CATEGORIES = [
  { id: "projects", label: "Projetos", Icon: FolderOpen },
  { id: "status", label: "Status", Icon: CircleDot },
  { id: "activity", label: "Atividade", Icon: Clock },
] as const;

type CategoryId = (typeof CATEGORIES)[number]["id"];

const ACTIVITY_SHORT: Record<ActivityWindow, string | null> = {
  any: null,
  hour: "1 h",
  day: "24 h",
  week: "7 d",
};

/** The category tabs and their panel, shared by the popover (side rail) and the bottom sheet (segmented row). */
function FilterContent(props: {
  layout: "rail" | "segmented";
  projects: ReadonlyArray<ProjectView>;
  filters: SidebarFilters;
  onChange: (next: SidebarFilters) => void;
  query: string;
  setQuery: (query: string) => void;
  category: CategoryId;
  setCategory: (category: CategoryId) => void;
}) {
  const { layout, projects, filters, onChange, query, setQuery, category, setCategory } = props;
  const rail = layout === "rail";
  const uid = useId();
  const tabId = (id: CategoryId) => `${uid}-tab-${id}`;
  const panelId = `${uid}-panel`;
  const headingId = `${uid}-heading`;
  const count = activeFilterCount(filters);
  const badges = {
    projects: filters.hiddenProjects.length || null,
    status: filters.statuses.length || null,
    activity: ACTIVITY_SHORT[filters.activity],
  };
  const badgeText = {
    projects: `, ${filters.hiddenProjects.length} ativos`,
    status: `, ${filters.statuses.length} ativos`,
    activity: ", filtro ativo",
  };
  const q = query.trim().toLowerCase();
  const visible = projects
    .filter((view) => q === "" || includes(view.project.title, q))
    .toSorted((a, b) => compareProjectTitles(a.project.title, b.project.title));
  const visibleKeys = new Set(visible.map(projectKey));

  const onTabKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const [prev, next] = rail ? ["ArrowUp", "ArrowDown"] : ["ArrowLeft", "ArrowRight"];
    const i = CATEGORIES.findIndex((c) => c.id === category);
    const target =
      e.key === prev
        ? i - 1
        : e.key === next
          ? i + 1
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? CATEGORIES.length - 1
              : null;
    if (target === null) return;
    e.preventDefault();
    const nextCategory = CATEGORIES[(target + CATEGORIES.length) % CATEGORIES.length]!;
    setCategory(nextCategory.id);
    document.getElementById(tabId(nextCategory.id))?.focus();
  };

  const tabs = (
    <div
      role="tablist"
      aria-orientation={rail ? "vertical" : "horizontal"}
      aria-label="Categorias de filtro"
      className={rail ? "flex flex-col gap-0.5" : "grid grid-cols-3 gap-1 rounded-lg bg-hover p-1"}
      onKeyDown={onTabKeyDown}
    >
      {CATEGORIES.map(({ id, label, Icon }) => {
        const selected = id === category;
        const badge = badges[id];
        return (
          <button
            key={id}
            id={tabId(id)}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={panelId}
            tabIndex={selected ? 0 : -1}
            onClick={() => setCategory(id)}
            className={cn(
              rail
                ? row
                : "flex h-9 min-w-0 cursor-default items-center justify-center gap-1.5 rounded-md px-2 text-fg-2 outline-offset-0 focus-visible:outline-2 focus-visible:outline-ring active:bg-selected",
              "text-[13px]",
              selected && (rail ? "bg-hover text-fg" : "bg-surface text-fg ring-1 ring-line"),
            )}
          >
            <Icon className="size-4 shrink-0" aria-hidden />
            <span className="truncate">{label}</span>
            {badge !== null && (
              <>
                <span
                  aria-hidden
                  className="rounded-full bg-accent-wash px-1.5 text-[10px] font-semibold text-accent-ink"
                >
                  {badge}
                </span>
                <span className="sr-only">{badgeText[id]}</span>
              </>
            )}
            {rail && selected && <ChevronRight className="ms-auto size-4 shrink-0" aria-hidden />}
          </button>
        );
      })}
    </div>
  );

  const clear = (
    <button
      type="button"
      className={cn(quick, rail ? "mbs-2 px-1.5 text-start" : "mbs-3 self-center")}
      disabled={count === 0}
      onClick={() => onChange(DEFAULT_FILTERS)}
    >
      Limpar filtros
    </button>
  );

  const panel = (
    <div
      role="tabpanel"
      id={panelId}
      aria-labelledby={tabId(category)}
      className={cn(
        "flex min-h-0 flex-col",
        rail ? "w-[300px] p-3" : "mbs-3 flex-1 overflow-y-auto",
      )}
    >
      {category === "projects" && (
        <>
          <div className="relative mbe-1 shrink-0">
            <Search
              className="pointer-events-none absolute start-2 inset-bs-1/2 size-3.5 -translate-y-1/2 text-fg-3"
              aria-hidden
            />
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
              className="h-8 w-full rounded-md bg-sidebar ps-7 pe-2 text-[13px] text-fg outline-offset-0 ring-1 ring-line-strong placeholder:text-fg-3 focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-search-cancel-button]:appearance-none"
            />
          </div>
          <div className="flex shrink-0 items-center justify-between gap-2 px-1 pbe-1">
            <span id={headingId} className="min-w-0 truncate text-[13px] font-medium text-fg-3">
              Mostrar projetos
            </span>
            <span className="flex gap-1">
              <button
                type="button"
                className={quick}
                onClick={() =>
                  onChange({
                    ...filters,
                    hiddenProjects: filters.hiddenProjects.filter((k) => !visibleKeys.has(k)),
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
                    hiddenProjects: [...new Set([...filters.hiddenProjects, ...visibleKeys])],
                  })
                }
              >
                Nenhum
              </button>
            </span>
          </div>
          <div role="group" aria-labelledby={headingId} className="min-h-0 overflow-y-auto">
            {visible.length === 0 && (
              <p className="px-1.5 py-2 text-[13px] text-fg-3">Nenhum projeto encontrado</p>
            )}
            {visible.map((view) => {
              const key = projectKey(view);
              return (
                <label key={key} className={option}>
                  <input
                    type="checkbox"
                    className="size-4"
                    checked={!filters.hiddenProjects.includes(key)}
                    onChange={() =>
                      onChange({ ...filters, hiddenProjects: toggle(filters.hiddenProjects, key) })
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
          <div id={headingId} className={heading}>
            Mostrar tarefas com status
          </div>
          <div role="group" aria-labelledby={headingId}>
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
                <span aria-hidden className="flex w-3 shrink-0 justify-center">
                  <StatusGlyph status={status} />
                </span>
                {STATUS_LABEL[status]}
              </label>
            ))}
          </div>
          <p className={hint}>{HINT}</p>
        </>
      )}
      {category === "activity" && (
        <>
          <div id={headingId} className={heading}>
            Atividade recente
          </div>
          <div role="radiogroup" aria-labelledby={headingId}>
            {(Object.keys(ACTIVITY_WINDOWS) as ActivityWindow[]).map((id) => (
              <label key={id} className={option}>
                <input
                  type="radio"
                  className="size-4"
                  name={`${uid}-activity`}
                  checked={filters.activity === id}
                  onChange={() => onChange({ ...filters, activity: id })}
                />
                {ACTIVITY_WINDOWS[id].label}
              </label>
            ))}
          </div>
          <p className={hint}>{HINT}</p>
        </>
      )}
    </div>
  );

  return rail ? (
    <>
      <div className="flex w-[170px] shrink-0 flex-col justify-between bg-surface p-2">
        {tabs}
        {clear}
      </div>
      {panel}
    </>
  ) : (
    <div className="flex min-h-0 flex-1 flex-col">
      {tabs}
      {panel}
      {clear}
    </div>
  );
}

function FilterPopover(props: {
  projects: ReadonlyArray<ProjectView>;
  filters: SidebarFilters;
  onChange: (next: SidebarFilters) => void;
}) {
  const { filters } = props;
  const count = activeFilterCount(filters);
  const narrow = useNarrow();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<CategoryId>("projects");
  const content = (layout: "rail" | "segmented") => (
    <FilterContent
      {...props}
      layout={layout}
      query={query}
      setQuery={setQuery}
      category={category}
      setCategory={setCategory}
    />
  );
  const triggerProps = {
    "aria-label": count ? `Filtros, ${count} ativos` : "Filtros",
    className: triggerClass,
    children: (
      <>
        <ListFilter className="size-3.5" aria-hidden />
        {count > 0 && (
          <span
            data-testid="filter-count"
            aria-hidden
            className="absolute -inset-bs-1 -inset-e-1 rounded-full bg-accent-wash px-1 text-[10px] font-semibold text-accent-ink"
          >
            {count}
          </span>
        )}
      </>
    ),
  };
  if (narrow) {
    return (
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Trigger {...triggerProps} />
        <Dialog.Portal keepMounted>
          <Dialog.Backdrop
            className={cn(
              "scrim fixed inset-0 z-50 bg-black/40",
              open ? "opacity-100" : "pointer-events-none opacity-0",
            )}
          />
          <Dialog.Popup
            aria-label="Filtros"
            data-open={open}
            className="sheet sheet-y fixed inset-x-0 inset-be-0 z-50 flex max-h-[80dvh] translate-y-full flex-col rounded-t-xl bg-popover p-3 pbe-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[var(--shadow-pop)] ring-1 ring-line-strong data-[open=true]:translate-y-0"
          >
            {content("segmented")}
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    );
  }
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger {...triggerProps} />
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
            className="flex max-h-[460px] min-h-62 max-w-[calc(100vw-16px)] overflow-clip rounded-lg bg-popover shadow-[var(--shadow-pop)] ring-1 ring-line-strong"
          >
            {content("rail")}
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
  /** Narrow screens show the sidebar as a sheet. */
  sheetOpen?: boolean;
  onSheetOpenChange?: (open: boolean) => void;
  onNewThread: (target: {
    environmentId: ProjectView["project"]["environmentId"];
    projectId: ProjectView["project"]["id"];
  }) => void;
}) {
  const { ready, projects, route, inboxCount, onNewThread } = props;
  const narrow = useNarrow();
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
  // A project stays when its title matches (with all its tarefas) or any tarefa title does.
  const shown = applySidebarFilters(projects, filters, now).flatMap(({ view, agents }) => {
    if (q === "" || includes(view.project.title, q)) return [{ view, agents }];
    const matching = agents.filter((agent) => includes(agent.title, q));
    return matching.length > 0 ? [{ view, agents: matching }] : [];
  });
  const open = route.name === "project" ? route : null;
  const [theme, toggleTheme] = useTheme();

  const aside = (
    <aside
      aria-label="Barra lateral"
      className={cn(
        "flex flex-col bg-sidebar",
        narrow ? "min-h-0 w-full flex-1" : "h-full w-[260px] shrink-0 border-e border-line",
      )}
    >
      <div className="flex items-center gap-1 px-3 pt-3 pb-2">
        <label className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md bg-hover px-2.5 text-fg-3 focus-within:outline-2 focus-within:outline-ring">
          <Search className="size-3.5 shrink-0" aria-hidden />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar"
            aria-label="Buscar tarefas"
            className="w-full bg-transparent text-fg outline-none placeholder:text-fg-2 focus-visible:outline-none"
          />
        </label>
        <FilterPopover projects={projects} filters={filters} onChange={changeFilters} />
      </div>

      <nav aria-label="Principal" className="flex flex-col gap-0.5 px-3">
        <a
          href={buildHash({ name: "home" })}
          className={cn(row, route.name === "home" && "bg-accent-wash text-accent-ink")}
          aria-current={route.name === "home" ? "page" : undefined}
        >
          <LayoutDashboard className="size-4 shrink-0" aria-hidden />
          Painel
        </a>
        <a
          href={buildHash({ name: "caixa", ref: null })}
          className={cn(row, route.name === "caixa" && "bg-accent-wash text-accent-ink")}
          aria-current={route.name === "caixa" ? "page" : undefined}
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
        </a>
        {MORE_ENTRIES.map(({ name, label, Icon }) => {
          const active = route.name === name;
          return (
            <a
              key={name}
              href={buildHash(name === "config" ? { name, page: "permissoes" } : { name })}
              className={cn(row, active && "bg-accent-wash text-accent-ink")}
              aria-current={active ? "page" : undefined}
            >
              <Icon className="size-4 shrink-0" aria-hidden />
              {label}
            </a>
          );
        })}
      </nav>

      <div className="mt-4 flex min-h-0 flex-1 flex-col">
        <h2 className="px-[22px] pb-1 text-xs font-medium text-fg-2">Projetos</h2>
        <div className="flex-1 overflow-y-auto px-3 pb-3">
          {!ready ? (
            <p className="px-2.5 text-fg-3">Carregando…</p>
          ) : projects.length === 0 ? (
            <div className="flex flex-col gap-2 px-2.5 text-fg-2">
              <p>Nenhum projeto ainda.</p>
              <p className="text-xs text-fg-3">
                Adicione um pelo terminal. O passo a passo está em apps/maestro/README.md.
              </p>
            </div>
          ) : shown.length === 0 && filtered && q === "" ? (
            <div className="flex flex-col gap-1 px-2.5 text-fg-3">
              <p>Nenhuma tarefa com esses filtros</p>
              <button
                type="button"
                className={quick}
                onClick={() => changeFilters(DEFAULT_FILTERS)}
              >
                Limpar filtros
              </button>
            </div>
          ) : shown.length === 0 ? (
            <p className="px-2.5 text-fg-3">Nenhuma tarefa encontrada</p>
          ) : (
            <ul className="flex flex-col gap-0.5">
              {shown.map(({ view, agents }) => {
                const { project } = view;
                const isOpen =
                  open?.environmentId === project.environmentId && open.projectId === project.id;
                const target = { environmentId: project.environmentId, projectId: project.id };
                return (
                  <li key={`${project.environmentId}/${project.id}`}>
                    <div className="group flex items-center gap-1">
                      <button
                        className={cn(row, "flex-1", isOpen && !open.threadId && "bg-accent-wash")}
                        aria-current={isOpen ? "true" : undefined}
                        onClick={() =>
                          navigate({ name: "project", ...target, tab: "conversa", threadId: null })
                        }
                      >
                        <ProjectIcon project={project} />
                        <span className="min-w-0 flex-1 truncate text-fg">{project.title}</span>
                        {view.agents.length > 0 && (
                          <Segments
                            statuses={view.segments.shown}
                            more={view.segments.more}
                            small
                          />
                        )}
                      </button>
                      <Button
                        size="icon"
                        className="[@media(hover:hover)_and_(pointer:fine)]:opacity-0 [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100 group-focus-within:opacity-100"
                        aria-label={`Nova conversa em ${project.title}`}
                        title="Nova conversa"
                        onClick={() => onNewThread(target)}
                      >
                        <Plus className="size-3.5" aria-hidden />
                      </Button>
                    </div>
                    {(narrowed || isOpen) && agents.length > 0 && (
                      <ul className="mt-0.5 flex flex-col gap-0.5 ps-5">
                        {agents.map((agent) => (
                          <li key={agent.id}>
                            <button
                              className={cn(
                                row,
                                "h-auto items-start py-1",
                                open?.threadId === agent.id && "bg-accent-wash",
                              )}
                              aria-current={open?.threadId === agent.id ? "true" : undefined}
                              onClick={() =>
                                navigate({
                                  name: "project",
                                  ...target,
                                  tab: agent.orchestrator ? "relatorio" : (open?.tab ?? "conversa"),
                                  threadId: agent.id,
                                })
                              }
                            >
                              <TaskRowBody agent={agent} />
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

      {narrow && (
        <div className="flex flex-wrap items-center gap-1 border-t border-line px-3 py-2 pbe-[max(0.5rem,env(safe-area-inset-bottom))]">
          <FocusControl />
          <Button className="ms-auto gap-2" onClick={toggleTheme}>
            {theme === "dark" ? (
              <Sun className="size-4" aria-hidden />
            ) : (
              <Moon className="size-4" aria-hidden />
            )}
            {theme === "dark" ? "Tema claro" : "Tema escuro"}
          </Button>
        </div>
      )}
    </aside>
  );
  if (!narrow) return aside;
  return (
    <SideSheet
      open={props.sheetOpen ?? false}
      onOpenChange={props.onSheetOpenChange ?? (() => {})}
      label="Menu"
      side="start"
    >
      {aside}
    </SideSheet>
  );
}
