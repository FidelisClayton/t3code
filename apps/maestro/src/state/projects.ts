import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { effectiveSnoozed } from "@t3tools/client-runtime/state/thread-settled";
import type { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { Atom } from "effect/reactivity";

import { STATUS_LABEL } from "~/components/StatusIcon";

import { environmentThreadShells } from "./atoms";
import { latestActivityAt, projectListAtom, type ProjectSummary } from "./shell";
import { resolveThreadStatus, type ThreadStatus } from "./status";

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
  | "source"
>;

export const MAX_SEGMENTS = 8;
const RECENT_MS = 7 * 86_400_000;

// Strongest first: the tarefa shows the strongest status of its agents.
const STATUS_ORDER: ReadonlyArray<ThreadStatus> = ["waiting", "error", "working", "done", "idle"];
const strength = (status: ThreadStatus) => STATUS_ORDER.indexOf(status);

export function rollupStatus(statuses: ReadonlyArray<ThreadStatus>): ThreadStatus {
  return statuses.toSorted((a, b) => strength(a) - strength(b))[0] ?? "idle";
}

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
  return agent.planProgress?.current ?? STATUS_LABEL[resolveThreadStatus(agent)];
}

export interface AgentView {
  readonly environmentId: EnvironmentId;
  readonly id: ThreadId;
  readonly projectId: ProjectId;
  readonly title: string;
  readonly status: ThreadStatus;
  readonly now: string;
  /** ISO time of the latest finished run, or null before one finished. */
  readonly lastRunAt: string | null;
  readonly latestActivityAt: string;
  readonly model: string;
  /** The agent's todo-list progress; null when it has no list. */
  readonly planProgress: AgentShell["planProgress"] | null;
}

export interface ProjectView {
  readonly project: ProjectSummary;
  /** The strongest status among the in-progress agents. */
  readonly status: ThreadStatus;
  /** In-progress agents, newest activity first; the sidebar lists all of them. */
  readonly agents: ReadonlyArray<AgentView>;
  readonly segments: ReturnType<typeof segmentsOf>;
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
  const agentsByProject = new Map<string, AgentView[]>();
  for (const shell of get(environmentThreadShells.navigationThreadShellsAtom)) {
    if (!isInProgress(shell, now)) continue;
    const key = projectKey({ environmentId: shell.environmentId, projectId: shell.projectId });
    const view: AgentView = {
      environmentId: shell.environmentId,
      id: shell.id,
      projectId: shell.projectId,
      title: shell.title,
      status: resolveThreadStatus(shell),
      now: agentNowLine(shell),
      lastRunAt: shell.latestRun?.completedAt ?? null,
      latestActivityAt: latestActivityAt(shell),
      model: shell.modelSelection.model,
      planProgress: shell.planProgress ?? null,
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
    return { project, status: rollupStatus(statuses), agents, segments: segmentsOf(statuses) };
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
