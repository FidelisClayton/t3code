import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it } from "vite-plus/test";

import {
  buildReviewActions,
  checkoutDiffRequest,
  groupCheckouts,
  type CheckoutShell,
} from "./review";

const NOW = "2026-12-09T12:00:00.000Z";
const project = {
  environmentId: EnvironmentId.make("env-1"),
  id: ProjectId.make("project-1"),
  title: "T",
  workspaceRoot: "/repo",
};

// An idle agent active an hour ago, in the project's root checkout.
const shell = (patch: Omit<Partial<CheckoutShell>, "id"> & { id: string }): CheckoutShell =>
  ({
    environmentId: "env-1",
    projectId: "project-1",
    title: patch.id,
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    pendingSubagentRequest: null,
    runtime: null,
    latestRun: null,
    lastVisitedAt: null,
    pendingBackgroundTasks: [],
    archivedAt: null,
    settledOverride: null,
    snoozedUntil: null,
    snoozedAt: null,
    createdAt: "2026-12-09T11:00:00.000Z",
    latestUserMessageAt: null,
    worktreePath: null,
    ...patch,
    id: ThreadId.make(patch.id),
  }) as CheckoutShell;

const running = { status: "running" } as CheckoutShell["runtime"];

describe("groupCheckouts", () => {
  it("groups agents without a worktree under the workspace root", () => {
    const groups = groupCheckouts(project, [shell({ id: "a" }), shell({ id: "b" })], NOW);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.cwd).toBe("/repo");
    expect(groups[0]?.agents.map((a) => a.id).toSorted()).toEqual(["a", "b"]);
  });

  it("gives an agent with its own worktree its own group", () => {
    const groups = groupCheckouts(
      project,
      [shell({ id: "a" }), shell({ id: "b", worktreePath: "/wt/b" })],
      NOW,
    );
    expect(groups.map((g) => g.cwd).toSorted()).toEqual(["/repo", "/wt/b"]);
  });

  it("flags a running agent in the checkout", () => {
    const [group] = groupCheckouts(project, [shell({ id: "a", runtime: running })], NOW);
    expect(group?.anyAgentRunning).toBe(true);
  });

  it("counts a snoozed running agent that is not listed", () => {
    const groups = groupCheckouts(
      project,
      [
        shell({ id: "a" }),
        shell({
          id: "snoozed",
          runtime: running,
          snoozedUntil: "2026-12-20T00:00:00.000Z",
          snoozedAt: "2026-12-09T10:00:00.000Z",
        }),
      ],
      NOW,
    );
    expect(groups[0]?.agents.map((a) => a.id)).toEqual(["a"]);
    expect(groups[0]?.anyAgentRunning).toBe(true);
  });

  it("counts a running thread of another project that works in the worktree", () => {
    const groups = groupCheckouts(
      project,
      [
        shell({ id: "a" }),
        shell({ id: "b", worktreePath: "/wt/b" }),
        shell({
          id: "x",
          projectId: ProjectId.make("project-2"),
          runtime: running,
          worktreePath: "/wt/b",
        }),
      ],
      NOW,
    );
    expect(groups.find((g) => g.cwd === "/wt/b")?.anyAgentRunning).toBe(true);
  });

  it("ignores a running thread of another project without a worktree", () => {
    const groups = groupCheckouts(
      project,
      [
        shell({ id: "a" }),
        shell({ id: "x", projectId: ProjectId.make("project-2"), runtime: running }),
      ],
      NOW,
    );
    expect(groups.find((g) => g.cwd === "/repo")?.anyAgentRunning).toBe(false);
  });

  it("ignores an archived running agent", () => {
    const [group] = groupCheckouts(
      project,
      [
        shell({ id: "a" }),
        shell({ id: "z", runtime: running, archivedAt: "2026-12-09T10:00:00.000Z" }),
      ],
      NOW,
    );
    expect(group?.anyAgentRunning).toBe(false);
  });
});

describe("checkoutDiffRequest", () => {
  const ref = { environmentId: EnvironmentId.make("env-1"), threadId: ThreadId.make("thread-1") };
  it("targets the full-thread diff for a range from turn 0", () => {
    const request = checkoutDiffRequest(ref, 0, 3);
    expect(request.fullThread?.input).toMatchObject({ toTurnCount: 3 });
    expect(request.turn).toBeNull();
  });
  it("targets the turn diff for any other range", () => {
    const request = checkoutDiffRequest(ref, 2, 3);
    expect(request.turn?.input).toMatchObject({ fromTurnCount: 2, toTurnCount: 3 });
    expect(request.fullThread).toBeNull();
  });
});

describe("buildReviewActions", () => {
  const status = {
    isRepo: true,
    hasPrimaryRemote: true,
    isDefaultRef: false,
    refName: "feature/x",
    hasWorkingTreeChanges: true,
    hasUpstream: true,
    aheadCount: 0,
    behindCount: 0,
    pr: null,
  } as never;

  it("enables commit with pt-BR labels when nothing runs", () => {
    const actions = buildReviewActions({ status, busy: false, agentRunning: false });
    expect(actions.quick).toMatchObject({
      disabled: false,
      action: "commit_push_pr",
      reason: null,
    });
    expect(actions.quick.label).toBe("Commit, push e PR");
  });

  it("disables everything with the agent-running reason", () => {
    const actions = buildReviewActions({ status, busy: false, agentRunning: true });
    expect(actions.quick.disabled).toBe(true);
    expect(actions.quick.reason).toContain("agente");
    expect(actions.items.every((item) => item.disabled && item.reason?.includes("agente"))).toBe(
      true,
    );
  });
});
