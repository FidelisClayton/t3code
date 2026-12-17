import type { ProjectView } from "./projects";
import type { ThreadStatus } from "./status";

export const ACTIVITY_WINDOWS = {
  any: { label: "Qualquer momento", ms: null },
  hour: { label: "Última hora", ms: 3_600_000 },
  day: { label: "Últimas 24 h", ms: 86_400_000 },
  week: { label: "Últimos 7 dias", ms: 7 * 86_400_000 },
} as const;

export type ActivityWindow = keyof typeof ACTIVITY_WINDOWS;

export interface SidebarFilters {
  /** `environmentId/projectId` of the hidden projects, so new projects show by default. */
  readonly hiddenProjects: ReadonlyArray<string>;
  readonly statuses: ReadonlyArray<ThreadStatus>;
  readonly activity: ActivityWindow;
}

export const DEFAULT_FILTERS: SidebarFilters = {
  hiddenProjects: [],
  statuses: [],
  activity: "any",
};

const STORAGE_KEY = "maestro.sidebarFilters";
const STATUSES: ReadonlyArray<ThreadStatus> = ["waiting", "working", "error", "done", "idle"];

export const projectKey = (view: ProjectView) => `${view.project.environmentId}/${view.project.id}`;

/** True when a status or activity filter makes the sidebar list agents. */
export const filtersAgents = (f: SidebarFilters) => f.statuses.length > 0 || f.activity !== "any";

/** How many filter groups are active, for the button badge. */
export const activeFilterCount = (f: SidebarFilters) =>
  Number(f.hiddenProjects.length > 0) +
  Number(f.statuses.length > 0) +
  Number(f.activity !== "any");

export function applySidebarFilters(
  projects: ReadonlyArray<ProjectView>,
  filters: SidebarFilters,
  now: number,
): ReadonlyArray<{ view: ProjectView; agents: ProjectView["agents"] }> {
  const hidden = new Set(filters.hiddenProjects);
  const windowMs = ACTIVITY_WINDOWS[filters.activity].ms;
  const narrow = filtersAgents(filters);
  return projects.flatMap((view) => {
    if (hidden.has(projectKey(view))) return [];
    if (!narrow) return [{ view, agents: view.agents }];
    const agents = view.agents.filter(
      (agent) =>
        (filters.statuses.length === 0 || filters.statuses.includes(agent.status)) &&
        (windowMs === null || now - Date.parse(agent.latestActivityAt) <= windowMs),
    );
    return agents.length > 0 ? [{ view, agents }] : [];
  });
}

export function parseFilters(raw: string | null): SidebarFilters {
  try {
    const data = JSON.parse(raw ?? "null") as Partial<Record<keyof SidebarFilters, unknown>> | null;
    if (data === null || typeof data !== "object") return DEFAULT_FILTERS;
    return {
      hiddenProjects: Array.isArray(data.hiddenProjects)
        ? data.hiddenProjects.filter((k): k is string => typeof k === "string")
        : [],
      statuses: Array.isArray(data.statuses)
        ? STATUSES.filter((s) => (data.statuses as unknown[]).includes(s))
        : [],
      activity:
        typeof data.activity === "string" && data.activity in ACTIVITY_WINDOWS
          ? (data.activity as ActivityWindow)
          : "any",
    };
  } catch {
    return DEFAULT_FILTERS;
  }
}

/** localStorage can throw (blocked site data, private windows), so every access is guarded. */
export function loadFilters(): SidebarFilters {
  try {
    return parseFilters(globalThis.localStorage?.getItem(STORAGE_KEY) ?? null);
  } catch {
    return DEFAULT_FILTERS;
  }
}

export function saveFilters(filters: SidebarFilters) {
  try {
    globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(filters));
  } catch {
    // Storage is unavailable: the filters last until reload.
  }
}
