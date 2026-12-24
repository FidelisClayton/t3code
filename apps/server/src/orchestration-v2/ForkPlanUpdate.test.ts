import { CommandId, RunId, ThreadId } from "@t3tools/contracts/baseSchemas";
import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";

import { buildMcpPlan } from "./ForkPlanUpdate.ts";
import { withPlanStepDurations } from "./ProviderEventIngestor.ts";

const command = (runId: string, text: string) => ({
  type: "thread.plan.update" as const,
  commandId: CommandId.make("cmd-1"),
  threadId: ThreadId.make("thread-1"),
  runId: RunId.make(runId),
  steps: [{ id: "U1", text, status: "running" as const }],
  explanation: "[Plan](https://example.com/plan)",
});

describe("buildMcpPlan", () => {
  it("builds an active todo_list with the steps", () => {
    const plan = buildMcpPlan(command("run-1", "First"));
    expect(plan).toMatchObject({
      kind: "todo_list",
      status: "active",
      runId: "run-1",
      steps: [{ id: "U1", text: "First", status: "running" }],
      explanation: "[Plan](https://example.com/plan)",
    });
  });

  it("keeps the plan id for the same run and replaces the steps", () => {
    const first = buildMcpPlan(command("run-1", "First"));
    const second = buildMcpPlan(command("run-1", "Second"));
    expect(second.id).toBe(first.id);
    expect(second.nodeId).toBe(first.nodeId);
    expect(second.steps[0]?.text).toBe("Second");
  });

  it("gives another run its own plan", () => {
    expect(buildMcpPlan(command("run-2", "First")).id).not.toBe(
      buildMcpPlan(command("run-1", "First")).id,
    );
  });
});

describe("withPlanStepDurations", () => {
  const at = (iso: string) => DateTime.makeUnsafe(iso);
  const plan = (status: "pending" | "running" | "completed", assignee?: string) => ({
    ...buildMcpPlan(command("run-1", "First")),
    steps: [
      { id: "U1", text: "First", status, ...(assignee === undefined ? {} : { assignee }) },
      { id: "U2", text: "Second", status: "pending" as const, parentId: "U1" },
    ],
  });

  it("keeps a step's assignee while it runs and after it completes", () => {
    const running = withPlanStepDurations(
      plan("running", "task:1"),
      undefined,
      at("2026-11-28T10:00:00Z"),
    );
    expect(running.steps[0]).toMatchObject({ assignee: "task:1", status: "running" });
    expect(running.steps[1]).toMatchObject({ parentId: "U1" });
    const done = withPlanStepDurations(
      plan("completed", "task:1"),
      running,
      at("2026-11-28T10:01:00Z"),
    );
    expect(done.steps[0]).toMatchObject({ assignee: "task:1", durationMs: 60_000 });
    expect(done.steps[1]).toMatchObject({ parentId: "U1" });
    const again = withPlanStepDurations(
      plan("completed", "task:1"),
      done,
      at("2026-11-28T10:02:00Z"),
    );
    expect(again.steps[0]).toMatchObject({ assignee: "task:1", durationMs: 60_000 });
  });

  it("does not add an assignee key to steps without one", () => {
    const result = withPlanStepDurations(plan("running"), undefined, at("2026-11-28T10:00:00Z"));
    expect(result.steps[0]).not.toHaveProperty("assignee");
  });
});
