import { useAtomValue } from "@effect/atom-react";
import { enabledEnvironmentIds } from "@t3tools/client-runtime/state/connections";
import { parseThreadKey, threadKey } from "@t3tools/client-runtime/state/entities";
import {
  threadRuntimeIsActive,
  type EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/models";
import type { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts";
import * as Option from "effect/Option";
import { Atom } from "effect/reactivity";

import { environmentCatalog, environmentShell, environmentThreadShells } from "./atoms";
import { resolveThreadStatus, type ThreadStatus } from "./status";

export type { ThreadStatus };

export interface ProjectSummary {
  readonly environmentId: EnvironmentId;
  readonly id: ProjectId;
  readonly title: string;
  readonly workspaceRoot: string;
}

export interface ThreadSummary {
  readonly environmentId: EnvironmentId;
  readonly id: ThreadId;
  readonly projectId: ProjectId;
  readonly title: string;
  readonly status: ThreadStatus;
  /** A run is active (including one blocked on an approval or a question). */
  readonly running: boolean;
  /** Why the last run failed, while the thread's status is `error`. */
  readonly error: string | null;
  /** ISO time of the newest message or finished run; the sidebar sorts by it, newest first. */
  readonly latestActivityAt: string;
  /** The provider instance the thread runs on, such as `claudeAgent` or `codex`. */
  readonly providerInstanceId: string;
}

export interface ProjectWithThreads {
  readonly project: ProjectSummary;
  /** Newest activity first. */
  readonly threads: ReadonlyArray<ThreadSummary>;
}

export interface SidebarState {
  /** False until every enabled environment has delivered its first snapshot. */
  readonly ready: boolean;
  /** Sorted by title. */
  readonly projects: ReadonlyArray<ProjectWithThreads>;
}

function toThreadSummary(shell: EnvironmentThreadShell): ThreadSummary {
  const status = resolveThreadStatus(shell);
  return {
    environmentId: shell.environmentId,
    id: shell.id,
    projectId: shell.projectId,
    title: shell.title,
    status,
    running: threadRuntimeIsActive(shell.runtime),
    error: status === "error" ? (shell.runtime?.lastError ?? null) : null,
    // ISO strings in one format sort as text; the shell's own updatedAt ticks while a reply streams.
    latestActivityAt: [shell.createdAt, shell.latestUserMessageAt, shell.latestRun?.completedAt]
      .filter((time): time is string => typeof time === "string")
      .reduce((latest, time) => (time > latest ? time : latest)),
    providerInstanceId: shell.providerInstanceId,
  };
}

const sidebarAtom = Atom.make((get): SidebarState => {
  const threadsByProject = new Map<string, ThreadSummary[]>();
  for (const shell of get(environmentThreadShells.navigationThreadShellsAtom)) {
    const key = `${shell.environmentId}\u0000${shell.projectId}`;
    const summary = toThreadSummary(shell);
    const list = threadsByProject.get(key);
    if (list === undefined) threadsByProject.set(key, [summary]);
    else list.push(summary);
  }
  const projects: ProjectWithThreads[] = [];
  let ready = true;
  let environmentCount = 0;
  for (const environmentId of enabledEnvironmentIds(get(environmentCatalog.catalogValueAtom))) {
    environmentCount += 1;
    const { snapshot } = get(environmentShell.stateValueAtom(environmentId));
    if (Option.isNone(snapshot)) {
      ready = false;
      continue;
    }
    for (const project of snapshot.value.projects) {
      if (project.archivedAt != null) continue;
      const threads = threadsByProject.get(`${environmentId}\u0000${project.id}`) ?? [];
      projects.push({
        project: {
          environmentId,
          id: project.id,
          title: project.title,
          workspaceRoot: project.workspaceRoot,
        },
        threads: threads.toSorted((a, b) => b.latestActivityAt.localeCompare(a.latestActivityAt)),
      });
    }
  }
  projects.sort((a, b) => a.project.title.localeCompare(b.project.title));
  return { ready: ready && environmentCount > 0, projects };
});

/** Projects with their threads, live. Backs the sidebar. */
export const useSidebar = (): SidebarState => useAtomValue(sidebarAtom);

const NO_THREAD_ATOM = Atom.make<ThreadSummary | null>(null);

export const threadSummaryAtom = Atom.family((key: string) => {
  const ref = parseThreadKey(key);
  return Atom.make((get): ThreadSummary | null => {
    const shell = get(environmentThreadShells.quietThreadShellAtom(ref));
    return shell === null ? null : toThreadSummary(shell);
  });
});

/** One thread's summary, or null while unknown or when the thread does not exist. */
export function useThreadSummary(
  ref: { readonly environmentId: EnvironmentId; readonly threadId: ThreadId } | null,
): ThreadSummary | null {
  return useAtomValue(ref === null ? NO_THREAD_ATOM : threadSummaryAtom(threadKey(ref)));
}
