import type { OrchestrationV2ThreadProjection } from "@t3tools/contracts/orchestrationV2";
import { describe, expect, it } from "vite-plus/test";

import { derivePlan } from "./plans";

type Projection = Pick<OrchestrationV2ThreadProjection, "plans" | "runs">;

const runs = [
  { id: "run-1", ordinal: 1 },
  { id: "run-2", ordinal: 2 },
] as unknown as Projection["runs"];
const step = (id: string, status: "pending" | "running" | "completed") => ({
  id,
  text: `Passo ${id}`,
  status,
});
const projection = (plans: unknown[]): Projection => ({ runs, plans }) as unknown as Projection;

describe("derivePlan", () => {
  it("skips a superseded proposed plan in favor of the active one", () => {
    const plan = derivePlan(
      projection([
        { id: "p2", kind: "proposed_plan", runId: "run-2", status: "superseded", markdown: "novo" },
        { id: "p1", kind: "proposed_plan", runId: "run-1", status: "active", markdown: "velho" },
      ]),
    );
    expect(plan.proposedPlan).toEqual({ id: "p1", markdown: "velho", status: "active" });
  });

  it("picks the newest todo list by run ordinal, whatever the array order", () => {
    const plan = derivePlan(
      projection([
        {
          id: "t2",
          kind: "todo_list",
          runId: "run-2",
          status: "active",
          steps: [step("b", "pending")],
        },
        {
          id: "t1",
          kind: "todo_list",
          runId: "run-1",
          status: "active",
          steps: [step("a", "completed")],
        },
      ]),
    );
    expect(plan.steps.map((s) => s.id)).toEqual(["b"]);
  });

  it("returns steps and progress for a thread with only a todo list", () => {
    const plan = derivePlan(
      projection([
        {
          id: "t1",
          kind: "todo_list",
          runId: "run-1",
          status: "active",
          steps: [step("a", "completed"), step("b", "running"), step("c", "pending")],
        },
      ]),
    );
    expect(plan.proposedPlan).toBeNull();
    expect(plan.steps).toHaveLength(3);
    expect(plan.progress).toEqual({ completed: 1, total: 3, current: "Passo b" });
  });

  it("has no plan and no progress for a thread without plans", () => {
    expect(derivePlan(projection([]))).toEqual({ proposedPlan: null, steps: [], progress: null });
  });
});
