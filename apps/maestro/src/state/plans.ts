import { useAtomValue } from "@effect/atom-react";
import { parseThreadKey, threadKey } from "@t3tools/client-runtime/state/entities";
import type {
  OrchestrationV2PlanArtifact,
  OrchestrationV2PlanStep,
  OrchestrationV2ThreadProjection,
} from "@t3tools/contracts/orchestrationV2";
import * as Atom from "effect/reactivity/Atom";

import { environmentThreadDetails } from "./atoms";
import type { ThreadRef } from "./commands";

export interface AgentPlan {
  readonly proposedPlan: {
    readonly id: string;
    readonly markdown: string;
    readonly status: OrchestrationV2PlanArtifact["status"];
  } | null;
  readonly steps: ReadonlyArray<OrchestrationV2PlanStep>;
  /** Null when the agent has no todo list. */
  readonly progress: {
    readonly completed: number;
    readonly total: number;
    readonly current: string | null;
  } | null;
}

/**
 * The newest plan of each kind that is not superseded. Snapshots do not load plans in run
 * order, so the run ordinal decides (as findLatestTaskList in apps/web does).
 */
export function derivePlan(
  projection: Pick<OrchestrationV2ThreadProjection, "plans" | "runs">,
): AgentPlan {
  const ordinals = new Map(projection.runs.map((run) => [run.id, run.ordinal]));
  const ordinal = (runId: string | null) =>
    runId === null ? -1 : (ordinals.get(runId as never) ?? -1);
  let proposed: Extract<(typeof projection.plans)[number], { kind: "proposed_plan" }> | null = null;
  let todo: Extract<(typeof projection.plans)[number], { kind: "todo_list" }> | null = null;
  for (const plan of projection.plans) {
    if (plan.status === "superseded") continue;
    if (plan.kind === "proposed_plan") {
      if (proposed === null || ordinal(plan.runId) >= ordinal(proposed.runId)) proposed = plan;
    } else if (todo === null || ordinal(plan.runId) >= ordinal(todo.runId)) {
      todo = plan;
    }
  }
  const steps = todo?.steps ?? [];
  return {
    proposedPlan:
      proposed === null
        ? null
        : { id: proposed.id, markdown: proposed.markdown, status: proposed.status },
    steps,
    progress:
      steps.length === 0
        ? null
        : {
            completed: steps.filter((step) => step.status === "completed").length,
            total: steps.length,
            current: steps.find((step) => step.status === "running")?.text ?? null,
          },
  };
}

const NO_PLAN_ATOM = Atom.make<AgentPlan | null>(null);

const planAtom = Atom.family((key: string) => {
  const ref = parseThreadKey(key);
  let previous: { plans: unknown; runs: unknown; value: AgentPlan } | null = null;
  return Atom.make((get): AgentPlan | null => {
    const thread = get(environmentThreadDetails.quietThreadAtom(ref));
    if (thread === null) return null;
    const { plans, runs } = thread.projection;
    if (previous?.plans !== plans || previous?.runs !== runs) {
      previous = { plans, runs, value: derivePlan(thread.projection) };
    }
    return previous.value;
  });
});

/** One agent's latest plan, or null while its detail loads. Opening it subscribes the thread. */
export const usePlan = (ref: ThreadRef | null): AgentPlan | null =>
  useAtomValue(ref === null ? NO_PLAN_ATOM : planAtom(threadKey(ref)));
