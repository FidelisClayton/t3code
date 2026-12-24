import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { effectiveSnoozed } from "@t3tools/client-runtime/state/thread-settled";
import type { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import * as DateTime from "effect/DateTime";
import * as Atom from "effect/reactivity/Atom";

import { STATUS_LABEL } from "~/components/StatusIcon";

import { agentFingerprint, tarefaFingerprint } from "../../supervisor/contract.ts";
import { environmentThreadShells } from "./atoms";
import { isOrchestratorShell, subagentParentIds } from "./orchestration";
import { latestActivityAt, projectListAtom, type ProjectSummary } from "./shell";
import { resolveThreadStatus, rollupStatus, STATUS_ORDER, type ThreadStatus } from "./status";

export { rollupStatus };
const strength = (status: ThreadStatus) => STATUS_ORDER.indexOf(status);
import { freshRow, supervisorAtom, type SupervisorState } from "./supervisor";

/** The shell fields the tarefa views read, so tests build fixtures from the real contract types. */
export type AgentShell = Pick<
  EnvironmentThreadShell,
  | "environmentId"
  | "id"
  | "projectId"
  | "title"
  | "hasPendingApprovals"
  | "hasPendingUserInput"
  | "pendingSubagentRequest"
  | "runtime"
  | "latestRun"
  | "lastVisitedAt"
  | "pendingBackgroundTasks"
  | "archivedAt"
  | "settledOverride"
  | "snoozedUntil"
  | "snoozedAt"
  | "createdAt"
  | "latestUserMessageAt"
  | "planProgress"
  | "runningSubagentCount"
  | "source"
>;

export const MAX_SEGMENTS = 8;
const RECENT_MS = 7 * 86_400_000;

/** Not archived, settled or snoozed, and either recent or something the user should look at. */
export function isInProgress(agent: AgentShell, now: string): boolean {
  if (agent.archivedAt !== null || agent.settledOverride === "settled") return false;
  if (effectiveSnoozed(agent, { now })) return false;
  if (resolveThreadStatus(agent) !== "idle") return true;
  return Date.parse(now) - Date.parse(latestActivityAt(agent)) <= RECENT_MS;
}

/** Up to `MAX_SEGMENTS` statuses, strongest first, and how many more the "+N" stands for. */
export function segmentsOf(statuses: ReadonlyArray<ThreadStatus>): {
  readonly shown: ReadonlyArray<ThreadStatus>;
  readonly more: number;
} {
  const sorted = statuses.toSorted((a, b) => strength(a) - strength(b));
  return { shown: sorted.slice(0, MAX_SEGMENTS), more: Math.max(0, sorted.length - MAX_SEGMENTS) };
}

/** What the agent is doing, from shell fields only: pending request, then plan step, then run state. */
export function agentNowLine(agent: AgentShell): string {
  if (agent.hasPendingApprovals || agent.pendingSubagentRequest === "approval") {
    return "Aguardando aprovação";
  }
  if (agent.hasPendingUserInput || agent.pendingSubagentRequest === "user_input") {
    return "Aguardando sua resposta";
  }
  const status = resolveThreadStatus(agent);
  const children = agent.runningSubagentCount ?? 0;
  if (agent.planProgress?.current == null && status === "working" && children > 0) {
    return `${children} ${children === 1 ? "sub-agente trabalhando" : "sub-agentes trabalhando"}`;
  }
  return agent.planProgress?.current ?? STATUS_LABEL[status];
}

export interface Line {
  readonly now: string;
  readonly nowSource: "supervisor" | "computed";
  /** Epoch ms the supervisor wrote the line; null for a computed one. */
  readonly nowAt: number | null;
}

/** The supervisor's line for a running agent while it matches live state (KTD6), else the computed one. */
export function agentLine(agent: AgentShell, supervisor: SupervisorState): Line {
  const row =
    resolveThreadStatus(agent) === "working"
      ? freshRow(supervisor, "agent", agent.id, agentFingerprint(agent.source))
      : null;
  return row === null
    ? { now: agentNowLine(agent), nowSource: "computed", nowAt: null }
    : { now: row.text, nowSource: "supervisor", nowAt: row.updatedAt };
}

/** The supervisor's tarefa line while the rollup and the agent counts still match, else null. */
export function tarefaLine(
  projectId: string,
  status: ThreadStatus,
  agentStatuses: ReadonlyArray<ThreadStatus>,
  supervisor: SupervisorState,
): { readonly text: string; readonly at: number } | null {
  const row = freshRow(supervisor, "tarefa", projectId, tarefaFingerprint(status, agentStatuses));
  return row === null ? null : { text: row.text, at: row.updatedAt };
}

export interface AgentView {
  readonly environmentId: EnvironmentId;
  readonly id: ThreadId;
  readonly projectId: ProjectId;
  readonly title: string;
  readonly status: ThreadStatus;
  readonly now: string;
  readonly nowSource: Line["nowSource"];
  readonly nowAt: Line["nowAt"];
  /** ISO time of the latest finished run, or null before one finished. */
  readonly lastRunAt: string | null;
  readonly latestActivityAt: string;
  readonly model: string;
  /** The agent's todo-list progress; null when it has no list. */
  readonly planProgress: AgentShell["planProgress"] | null;
  /** Opens on the Relatório tab instead of Conversa. */
  readonly orchestrator?: boolean;
}

export interface ProjectView {
  readonly project: ProjectSummary;
  /** The strongest status among the in-progress agents. */
  readonly status: ThreadStatus;
  /** In-progress agents, newest activity first; the sidebar lists all of them. */
  readonly agents: ReadonlyArray<AgentView>;
  readonly segments: ReturnType<typeof segmentsOf>;
  /** The supervisor's status line for the tarefa while it matches live state. */
  readonly line: { readonly text: string; readonly at: number } | null;
}

export interface ProjectsState {
  readonly ready: boolean;
  /** Every non-archived project; tarefas with agents in progress come first. */
  readonly projects: ReadonlyArray<ProjectView>;
}

const projectKey = (ref: { environmentId: EnvironmentId; projectId: ProjectId }) =>
  `${ref.environmentId}\u0000${ref.projectId}`;

// shortcut: "now" is read when a shell changes, so the 7-day window moves on the next change, not on a timer.
const projectsAtom = Atom.make((get): ProjectsState => {
  const now = DateTime.formatIso(DateTime.nowUnsafe());
  const supervisor = get(supervisorAtom);
  const agentsByProject = new Map<string, AgentView[]>();
  const shells = get(environmentThreadShells.navigationThreadShellsAtom);
  // The navigation list leaves sub-agents out, so parents are found in the full quiet list.
  const parentIds = subagentParentIds(get(environmentThreadShells.quietThreadShellsAtom));
  for (const shell of shells) {
    if (!isInProgress(shell, now)) continue;
    const key = projectKey({ environmentId: shell.environmentId, projectId: shell.projectId });
    const view: AgentView = {
      environmentId: shell.environmentId,
      id: shell.id,
      projectId: shell.projectId,
      title: shell.title,
      status: resolveThreadStatus(shell),
      ...agentLine(shell, supervisor),
      lastRunAt: shell.latestRun?.completedAt ?? null,
      latestActivityAt: latestActivityAt(shell),
      model: shell.modelSelection.model,
      planProgress: shell.planProgress ?? null,
      orchestrator: isOrchestratorShell(shell, parentIds),
    };
    const list = agentsByProject.get(key);
    if (list === undefined) agentsByProject.set(key, [view]);
    else list.push(view);
  }
  const { ready, projects } = get(projectListAtom);
  const views = projects.map((project): ProjectView => {
    const agents = (
      agentsByProject.get(
        projectKey({ environmentId: project.environmentId, projectId: project.id }),
      ) ?? []
    ).toSorted((a, b) => b.latestActivityAt.localeCompare(a.latestActivityAt));
    const statuses = agents.map((agent) => agent.status);
    const status = rollupStatus(statuses);
    return {
      project,
      status,
      agents,
      segments: segmentsOf(statuses),
      line: agents.length === 0 ? null : tarefaLine(project.id, status, statuses, supervisor),
    };
  });
  // Stable sort: tarefas without agents in progress keep their title order after the rest.
  views.sort((a, b) => Number(b.agents.length > 0) - Number(a.agents.length > 0));
  return { ready, projects: views };
});

const projectAtom = Atom.family((key: string) =>
  Atom.make(
    (get) =>
      get(projectsAtom).projects.find(
        (view) =>
          projectKey({ environmentId: view.project.environmentId, projectId: view.project.id }) ===
          key,
      ) ?? null,
  ),
);

/** Tarefas with their agents in progress, live. Backs Painel and the sidebar. */
export const useProjects = (): ProjectsState => useAtomValue(projectsAtom);

/** One tarefa, or null while it is unknown (or the snapshot has not arrived). */
export const useProject = (ref: {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
}): ProjectView | null => useAtomValue(projectAtom(projectKey(ref)));
