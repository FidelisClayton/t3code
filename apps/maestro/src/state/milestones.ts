// oxlint-disable effecttsgo/global-date -- UI code runs in React handlers and hooks, outside an Effect runtime.
import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { isProviderNativeSubagentThread } from "@t3tools/contracts/orchestrationV2";
import * as Atom from "effect/reactivity/Atom";

import type { Summary } from "../../supervisor/contract.ts";
import { environmentThreadShells } from "./atoms";
import { findOrchestrators } from "./orchestration";
import type { AgentShell } from "./projects";
import { appAtomRegistry } from "./registry";
import { resolveThreadStatus } from "./status";
import { supervisorAtom } from "./supervisor";

export type MilestoneKind = "parte-pronta" | "parte-falhou" | "objetivo-concluido";

export interface Milestone {
  /** `${kind}:${threadId}:${latestRunId}`: a new run makes a new milestone. */
  readonly id: string;
  readonly kind: MilestoneKind;
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  readonly orchestratorId: ThreadId;
  readonly orchestratorTitle: string;
  /** The part's thread; the orchestrator itself for `objetivo-concluido`. */
  readonly threadId: ThreadId;
  readonly partTitle: string | null;
  readonly text: string;
  /** Epoch ms the run finished. */
  readonly at: number;
}

export const MILESTONE_WINDOW_MS = 24 * 3_600_000;
const STORAGE_KEY = "maestro.milestones.dismissed";
const MAX_DISMISSED = 500;

const completedAt = (shell: AgentShell): number | null => {
  const value = Date.parse(shell.latestRun?.completedAt ?? "");
  return Number.isFinite(value) ? value : null;
};

export function deriveMilestones(input: {
  readonly shells: ReadonlyArray<AgentShell>;
  /** Supervisor summaries, keyed `<scope>:<id>`. */
  readonly summaries: Readonly<Record<string, Summary>>;
  readonly dismissed: ReadonlySet<string>;
  readonly now: number;
}): ReadonlyArray<Milestone> {
  const { shells, summaries, dismissed, now } = input;
  const out: Milestone[] = [];
  const projects = new Set(shells.map((s) => JSON.stringify([s.environmentId, s.projectId])));
  for (const key of projects) {
    const [environmentId, projectId] = JSON.parse(key) as [string, string];
    const scoped = shells.filter((s) => s.environmentId === environmentId);
    for (const orchestrator of findOrchestrators(scoped, projectId)) {
      const children = scoped.filter(
        (s) =>
          s.archivedAt === null &&
          s.source.lineage.parentThreadId === orchestrator.id &&
          s.source.lineage.relationshipToParent === "subagent" &&
          !isProviderNativeSubagentThread(s.source),
      );
      const base = {
        environmentId: orchestrator.environmentId,
        projectId: orchestrator.projectId,
        orchestratorId: orchestrator.id,
        orchestratorTitle: orchestrator.title,
      };
      const push = (m: Omit<Milestone, keyof typeof base | "id">, shell: AgentShell) => {
        const id = `${m.kind}:${m.threadId}:${shell.latestRun?.runId ?? "none"}`;
        if (!dismissed.has(id) && now - m.at <= MILESTONE_WINDOW_MS)
          out.push({ ...base, ...m, id });
      };
      const partText = (shell: AgentShell, fallback: string) =>
        summaries[`part:${shell.id}`]?.text ?? fallback;
      for (const child of children) {
        const status = resolveThreadStatus(child);
        const at = completedAt(child);
        if (at === null) continue;
        // A failure the user already opened settles to idle, so the run's own status decides too.
        const failed = status === "error" || child.latestRun?.status === "failed";
        if (failed || child.latestRun?.status === "completed") {
          push(
            {
              kind: failed ? "parte-falhou" : "parte-pronta",
              threadId: child.id,
              partTitle: child.title,
              text: partText(child, failed ? "Falhou." : "Terminou."),
              at,
            },
            child,
          );
        }
      }
      const orchStatus = resolveThreadStatus(orchestrator);
      const times = children.map(completedAt);
      if (
        (orchStatus === "idle" || orchStatus === "done") &&
        children.length > 0 &&
        children.every((c) => !["working", "waiting"].includes(resolveThreadStatus(c))) &&
        times.every((t) => t !== null)
      ) {
        push(
          {
            kind: "objetivo-concluido",
            threadId: orchestrator.id,
            partTitle: null,
            text: "Todas as partes terminaram.",
            at: Math.max(...(times as number[])),
          },
          orchestrator,
        );
      }
    }
  }
  return out.toSorted((a, b) => b.at - a.at);
}

function loadDismissed(): ReadonlyArray<string> {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(data) ? data.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

const dismissedAtom = Atom.keepAlive(Atom.make<ReadonlyArray<string>>(loadDismissed()));

export function dismissMilestone(id: string): void {
  const next = [...appAtomRegistry.get(dismissedAtom).filter((v) => v !== id), id].slice(
    -MAX_DISMISSED,
  );
  appAtomRegistry.set(dismissedAtom, next);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage full or blocked: the dismissal lasts until reload.
  }
}

const milestonesAtom = Atom.make((get) => {
  const { summaries, connected } = get(supervisorAtom);
  return deriveMilestones({
    shells: get(environmentThreadShells.threadShellsAtom),
    summaries: connected ? summaries : {},
    dismissed: new Set(get(dismissedAtom)),
    now: Date.now(),
  });
});

/** Orchestrator milestones from every environment, newest first, dismissed ones left out. */
export const useMilestones = (): ReadonlyArray<Milestone> => useAtomValue(milestonesAtom);
