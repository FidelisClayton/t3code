import type { AgentView, ProjectView } from "~/state/projects";
import type { ThreadStatus } from "~/state/status";

export const BOARD_COLUMNS = [
  { status: "waiting", title: "Precisa de você" },
  { status: "working", title: "Trabalhando" },
  { status: "error", title: "Com erro" },
  { status: "done", title: "Concluídas" },
] as const satisfies ReadonlyArray<{ status: ThreadStatus; title: string }>;

export interface BoardCard {
  readonly project: string;
  readonly agent: AgentView;
}

/** Agents grouped by status in column order, each column newest first. Idle agents (finished and already seen) count as done. */
export function boardColumns(projects: ReadonlyArray<ProjectView>) {
  return BOARD_COLUMNS.map((column) => ({
    ...column,
    cards: projects
      .flatMap((view) =>
        view.agents
          .filter((agent) => (agent.status === "idle" ? "done" : agent.status) === column.status)
          .map((agent): BoardCard => ({ project: view.project.title, agent })),
      )
      .toSorted((a, b) => b.agent.latestActivityAt.localeCompare(a.agent.latestActivityAt)),
  }));
}

/** "etapa 4 de 6" while the agent has a todo list. */
export function stepText(progress: AgentView["planProgress"]): string | null {
  return progress && progress.total > 0
    ? `etapa ${Math.min(progress.completed + 1, progress.total)} de ${progress.total}`
    : null;
}
