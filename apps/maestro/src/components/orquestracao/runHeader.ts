import {
  orchestrationV2RunWorkStartedAt,
  type OrchestrationV2Run,
} from "@t3tools/contracts/orchestrationV2";
import * as DateTime from "effect/DateTime";

const ACTIVE = new Set(["starting", "running", "waiting"]);
const TOOL_TYPES = new Set(["command_execution", "file_change", "dynamic_tool"]);

type RunLike = Pick<
  OrchestrationV2Run,
  "startedAt" | "workStartedAt" | "requestedAt" | "completedAt"
> & { readonly status: string };

/** First run start to now while a run is active, else to the last run's end; null before any run started. */
export function elapsedMs(runs: ReadonlyArray<RunLike>, now: number): number | null {
  const started = runs.filter((run) => run.status !== "rolled_back" && run.startedAt !== null);
  if (started.length === 0) return null;
  const start = Math.min(
    ...started.map((run) => DateTime.toEpochMillis(orchestrationV2RunWorkStartedAt(run))),
  );
  const active = started.some((run) => ACTIVE.has(run.status));
  const ends = started.flatMap((run) =>
    run.completedAt === null ? [] : [DateTime.toEpochMillis(run.completedAt)],
  );
  const end = active ? now : ends.length === 0 ? null : Math.max(...ends);
  return end === null ? null : Math.max(0, end - start);
}

export const toolCount = (items: ReadonlyArray<{ readonly item: { readonly type: string } }>) =>
  items.filter((row) => TOOL_TYPES.has(row.item.type)).length;

/** The step in progress (1-based), or the number done when none runs; null without a todo list. */
export function stepNumber(
  steps: ReadonlyArray<{ readonly status: string }>,
): { n: number; of: number } | null {
  if (steps.length === 0) return null;
  const running = steps.findIndex((step) => step.status === "running");
  const done = steps.filter((step) => step.status === "completed").length;
  return { n: running === -1 ? done : running + 1, of: steps.length };
}
