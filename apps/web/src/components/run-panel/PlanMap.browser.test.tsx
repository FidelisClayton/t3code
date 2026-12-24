import { EnvironmentId, NodeId, PlanId, RunId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2PlanArtifact } from "@t3tools/contracts/orchestrationV2";
import * as DateTime from "effect/DateTime";
import { expect, it, vi } from "vite-plus/test";

const state = vi.hoisted(() => ({
  child: null as object | null,
  providers: new Map<string, unknown[]>(),
}));
vi.mock("../../state/entities", () => ({
  useQuietThreadProjection: () => (state.child ? { projection: state.child } : null),
  useThreadStatus: () => "live",
}));
vi.mock("../../state/environments", () => ({
  useEnvironment: () => ({ connection: { phase: "connected" } }),
  useEnvironmentProviders: () => state.providers,
}));
import "~/index.css";
import { render } from "../../../test/render";
import { makeThreadProjectionFixture } from "../../test-fixtures";
import { PlanMap, PlanProgress } from "./PlanMap";
import type { RunPanelRow } from "./runPanelModel";

const environmentId = EnvironmentId.make("local");
const threadRef = { environmentId, threadId: ThreadId.make("parent") };
/** Restores shared mock state and the clock when the test ends, even if it fails. */
const resetState = () => ({
  [Symbol.dispose]() {
    state.child = null;
    state.providers = new Map();
    vi.useRealTimers();
  },
});

const childRef = { environmentId, threadId: ThreadId.make("child") };

type Step = Extract<OrchestrationV2PlanArtifact, { kind: "todo_list" }>["steps"][number];
const todo = (
  steps: Step[],
  explanation?: string,
  threadId = threadRef.threadId,
): OrchestrationV2PlanArtifact => ({
  id: PlanId.make(`plan-${threadId}`),
  threadId,
  runId: RunId.make("run"),
  nodeId: NodeId.make("plan"),
  kind: "todo_list",
  status: "active",
  steps,
  ...(explanation ? { explanation } : {}),
});

const childRow: RunPanelRow = {
  key: "child",
  kind: "child",
  title: "Plan agent",
  status: "running",
  group: "working",
  thread: childRef,
  agentId: "task-1",
  model: "Haiku",
};

it("shows each step with its status, the next step first, and the running step marked", async () => {
  const plan = todo([
    { id: "U1", text: "Read schema", status: "completed", durationMs: 4 * 60_000 },
    { id: "U2", text: "Apply migration", status: "running" },
    { id: "U3", text: "Write tests", status: "pending" },
  ]);
  await using screen = await render(
    <PlanMap plan={plan} activeRun threadRef={threadRef} rows={[]} />,
  );
  await expect.element(screen.getByRole("img", { name: "Done" })).toBeVisible();
  await expect.element(screen.getByRole("img", { name: "Running" })).toBeVisible();
  await expect.element(screen.getByRole("img", { name: "Queued" })).toBeVisible();
  await expect.element(screen.getByText("4m", { exact: true })).toBeVisible();
  await expect.element(screen.getByRole("img", { name: "1 of 3 steps done" })).toBeVisible();
  await expect.element(screen.getByText("Last reported running")).not.toBeInTheDocument();
});

it("marks a running step as last reported when the run is not active", async () => {
  const plan = todo([{ id: "U1", text: "Apply migration", status: "running" }]);
  await using screen = await render(
    <PlanMap plan={plan} activeRun={false} threadRef={threadRef} rows={[]} />,
  );
  await expect.element(screen.getByText("Last reported running", { exact: true })).toBeVisible();
  await expect.element(screen.getByRole("img", { name: "Last reported running" })).toBeVisible();
});

it("expands a delegated step into the child's plan and keeps unmatched steps plain", async () => {
  using _reset = resetState();
  state.child = {
    ...makeThreadProjectionFixture(),
    plans: [
      todo(
        [
          { id: "C1", text: "Draft the contract", status: "completed" },
          { id: "C2", text: "Review the draft", status: "running" },
        ],
        undefined,
        childRef.threadId,
      ),
    ],
  };
  const plan = todo([
    { id: "P1", text: "Implementation", status: "pending" },
    { id: "U1", parentId: "P1", text: "Delegated work", status: "running", assignee: "task-1" },
    { id: "U2", text: "Unmatched work", status: "pending", assignee: "someone-else" },
  ]);
  await using screen = await render(
    <PlanMap
      plan={plan}
      activeRun
      threadRef={threadRef}
      rows={[childRow]}
      rowLabel={() => "Running"}
    />,
  );
  await expect.element(screen.getByRole("link", { name: "Plan agent" })).toBeVisible();
  await expect.element(screen.getByText("Haiku · 1/2", { exact: true })).toBeVisible();
  await expect.element(screen.getByText("Draft the contract")).toBeVisible();
  const parent = screen.getByText("Implementation", { exact: true }).element().closest("li");
  expect(parent?.querySelector("ol button")?.textContent).toContain("Delegated work");
  await expect.element(screen.getByRole("img", { name: "0 of 3 steps done" })).toBeVisible();
  await expect
    .element(screen.getByRole("button", { name: /Unmatched work/ }))
    .not.toBeInTheDocument();
  await screen.getByRole("button", { name: /Delegated work/ }).click();
  await expect.element(screen.getByText("Draft the contract")).not.toBeInTheDocument();
});

it("shows the delegate header with its status when the child has no plan yet", async () => {
  using _reset = resetState();
  state.child = { ...makeThreadProjectionFixture(), plans: [] };
  const plan = todo([{ id: "U1", text: "Delegated work", status: "running", assignee: "task-1" }]);
  await using screen = await render(
    <PlanMap
      plan={plan}
      activeRun
      threadRef={threadRef}
      rows={[childRow]}
      rowLabel={() => "Running"}
    />,
  );
  await expect.element(screen.getByText("Haiku · Running", { exact: true })).toBeVisible();
});

it("links the plan title and counts finished steps for the header", async () => {
  const plan = todo(
    [
      { id: "U1", text: "A", status: "completed" },
      { id: "U2", text: "B", status: "pending" },
    ],
    "[Sidebar plan](https://example.com/plan.md)",
  );
  await using screen = await render(
    <>
      <PlanProgress plan={plan} />
      <PlanMap plan={plan} activeRun threadRef={threadRef} rows={[]} />
    </>,
  );
  await expect.element(screen.getByText("1 of 2 done", { exact: true })).toBeVisible();
  await expect
    .element(screen.getByRole("link", { name: "Sidebar plan" }))
    .toHaveAttribute("href", "https://example.com/plan.md");
});

it("shows the model display name from the provider catalog and falls back to the raw id", async () => {
  using _reset = resetState();
  state.child = { ...makeThreadProjectionFixture(), plans: [] };
  state.providers = new Map([
    [
      environmentId,
      [
        {
          driver: "claudeAgent",
          models: [{ slug: "claude-sonnet-5-5", name: "Claude Sonnet 5.5" }],
        },
      ],
    ],
  ]);
  const plan = todo([{ id: "U1", text: "Delegated work", status: "running", assignee: "task-1" }]);
  const render1 = async (model: string) =>
    render(
      <PlanMap
        plan={plan}
        activeRun
        threadRef={threadRef}
        rows={[{ ...childRow, model }]}
        rowLabel={() => "Running"}
      />,
    );
  {
    await using screen = await render1("claude-sonnet-5-5");
    await expect.element(screen.getByText("claude-sonnet-5-5")).not.toBeInTheDocument();
    await expect.element(screen.getByText(/Sonnet 5\.5 · Running/)).toBeVisible();
  }
  {
    await using screen = await render1("unknown-model");
    await expect.element(screen.getByText("unknown-model · Running")).toBeVisible();
  }
});

it("shows elapsed time on a last-reported-running step up to the last plan write, none without an anchor or write", async () => {
  using _reset = resetState();
  vi.setSystemTime(Date.parse("2026-01-02T01:00:00Z"));
  const anchor = "2026-01-01T00:55:00Z";
  const steps: Step[] = [
    { id: "U1", text: "Anchored", status: "running", durationAnchorAt: anchor },
    { id: "U2", text: "Unanchored", status: "running" },
  ];
  const written = { ...todo(steps), updatedAt: DateTime.makeUnsafe("2026-01-01T01:00:00Z") };
  {
    await using screen = await render(
      <PlanMap plan={written} activeRun={false} threadRef={threadRef} rows={[]} />,
    );
    await expect.element(screen.getByText("5m", { exact: true })).toBeVisible();
    expect(screen.container.querySelectorAll("[class*='plan-dur']")).toHaveLength(1);
  }
  await using screen = await render(
    <PlanMap plan={todo(steps)} activeRun={false} threadRef={threadRef} rows={[]} />,
  );
  expect(screen.container.querySelectorAll("[class*='plan-dur']")).toHaveLength(0);
});

it.each([
  ["failed", "Failed"],
  ["interrupted", "Interrupted"],
] as const)("marks a running step with a %s child as %s", async (status, name) => {
  const plan = todo([{ id: "U1", text: "Delegated", status: "running", assignee: "task-1" }]);
  await using screen = await render(
    <PlanMap
      plan={plan}
      activeRun
      threadRef={threadRef}
      rows={[{ ...childRow, status }]}
      rowLabel={() => name}
    />,
  );
  await expect.element(screen.getByRole("img", { name, exact: true }).first()).toBeVisible();
});

it("keeps a completed step Done when its child failed", async () => {
  const plan = todo([{ id: "U1", text: "Delegated", status: "completed", assignee: "task-1" }]);
  await using screen = await render(
    <PlanMap
      plan={plan}
      activeRun
      threadRef={threadRef}
      rows={[{ ...childRow, status: "failed" }]}
      rowLabel={() => "Failed"}
    />,
  );
  await expect.element(screen.getByRole("img", { name: "Done" })).toBeVisible();
  await expect.element(screen.getByRole("img", { name: "Failed" })).not.toBeInTheDocument();
});

it("matches an assignee to a child by thread id when the agent id differs", async () => {
  const plan = todo([
    { id: "U1", text: "Delegated", status: "running", assignee: childRef.threadId },
  ]);
  await using screen = await render(
    <PlanMap
      plan={plan}
      activeRun
      threadRef={threadRef}
      rows={[{ ...childRow, agentId: "other" }]}
      rowLabel={() => "Running"}
    />,
  );
  await expect.element(screen.getByRole("button", { name: /Delegated/ })).toBeVisible();
});

it("drops the warning surface on a stopped row inside a delegate block", async () => {
  using _reset = resetState();
  state.child = {
    ...makeThreadProjectionFixture(),
    plans: [
      todo([{ id: "C1", text: "Child step", status: "running" }], undefined, childRef.threadId),
    ],
  };
  const plan = todo([{ id: "U1", text: "Delegated work", status: "running", assignee: "task-1" }]);
  await using screen = await render(
    <PlanMap
      plan={plan}
      activeRun={false}
      threadRef={threadRef}
      rows={[{ ...childRow, status: "ended" }]}
      rowLabel={() => "Ended"}
    />,
  );
  document.documentElement.style.setProperty("--warning-surface", "rgb(255, 200, 0)");
  const rows = [...screen.container.querySelectorAll("[class*='plan-row'][data-tone='stopped']")];
  expect(rows).toHaveLength(2);
  const [parent, child] = rows.map((row) => getComputedStyle(row).backgroundColor);
  expect(child).toBe("rgba(0, 0, 0, 0)");
  expect(parent).not.toBe("rgba(0, 0, 0, 0)");
  document.documentElement.style.removeProperty("--warning-surface");
});
