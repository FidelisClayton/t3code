// The browser's status words for a thread, so a tarefa line's fingerprint matches what Maestro computes (KTD6).
import { presentThreadShell } from "@t3tools/client-runtime/state/models";
import { effectiveSnoozed } from "@t3tools/client-runtime/state/thread-settled";
import {
  isListedThreadLineage,
  type EnvironmentId,
  type OrchestrationV2ThreadShell,
} from "@t3tools/contracts";

import { resolveThreadStatus, type ThreadStatus } from "../src/state/status.ts";

export type { ThreadStatus };

const RECENT_MS = 7 * 86_400_000;
// Strongest first, as in src/state/projects.ts.
const STATUS_ORDER: ReadonlyArray<ThreadStatus> = ["waiting", "error", "working", "done", "idle"];

const present = (thread: OrchestrationV2ThreadShell) =>
  presentThreadShell("supervisor" as EnvironmentId, thread);

/** The tarefa's agents as Maestro lists them, and the tarefa's rollup status. */
export const tarefaState = (
  threads: Iterable<OrchestrationV2ThreadShell>,
  projectId: string,
  now: number,
) => {
  const nowIso = new Date(now).toISOString();
  const members: Array<{ readonly title: string; readonly status: ThreadStatus }> = [];
  for (const thread of threads) {
    // Sub-agents sit under their orchestrator, not in the list; the mirror holds no archived threads.
    if (thread.projectId !== projectId || !isListedThreadLineage(thread.lineage)) continue;
    if (thread.settledOverride === "settled") continue;
    const shell = present(thread);
    if (effectiveSnoozed(shell, { now: nowIso })) continue;
    const status = resolveThreadStatus(shell);
    const activity = [shell.createdAt, shell.latestUserMessageAt, shell.latestRun?.completedAt]
      .filter((time): time is string => typeof time === "string")
      .reduce((latest, time) => (time > latest ? time : latest));
    if (status === "idle" && now - Date.parse(activity) > RECENT_MS) continue;
    members.push({ title: thread.title, status });
  }
  const statuses = members.map((m) => m.status);
  return {
    members,
    statuses,
    status: STATUS_ORDER.find((s) => statuses.includes(s)) ?? ("idle" as ThreadStatus),
  };
};
