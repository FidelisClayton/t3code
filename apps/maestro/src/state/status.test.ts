import { describe, expect, it } from "vite-plus/test";

import { resolveThreadStatus, type ThreadStatusInput } from "./status";

const idle: ThreadStatusInput = {
  hasPendingApprovals: false,
  hasPendingUserInput: false,
  pendingSubagentRequest: null,
  runtime: null,
  latestRun: null,
  lastVisitedAt: null,
  pendingBackgroundTasks: [],
};

const runtime = (status: string, extra: object = {}) =>
  ({ status, ...extra }) as ThreadStatusInput["runtime"];

const completedRun = (status: string, completedAt: string) =>
  ({ status, completedAt }) as ThreadStatusInput["latestRun"];

describe("resolveThreadStatus", () => {
  it.each([
    ["an approval", { hasPendingApprovals: true }],
    ["a user input", { hasPendingUserInput: true }],
    ["a subagent approval", { pendingSubagentRequest: "approval" }],
    ["a subagent user input", { pendingSubagentRequest: "user_input" }],
  ] as const)("waits on %s", (_name, patch) => {
    expect(resolveThreadStatus({ ...idle, runtime: runtime("running"), ...patch })).toBe("waiting");
  });

  it.each(["preparing", "running"])("works while the run is %s", (status) => {
    expect(resolveThreadStatus({ ...idle, runtime: runtime(status) })).toBe("working");
  });

  it.each(["connecting", "reconnecting", "offline"])(
    "works while an active run's connection is %s",
    (connectionPhase) => {
      expect(
        resolveThreadStatus({
          ...idle,
          runtime: runtime("running"),
          connectionPhase,
        } as ThreadStatusInput),
      ).toBe("working");
    },
  );

  it("works while a running run waits on a child thread, and idles otherwise", () => {
    expect(
      resolveThreadStatus({ ...idle, runtime: runtime("running"), blockedOnThreadWait: true }),
    ).toBe("working");
    expect(resolveThreadStatus({ ...idle, runtime: runtime("idle") })).toBe("idle");
  });

  it("is idle while a guest request waits", () => {
    expect(resolveThreadStatus({ ...idle, pendingGuestMessageCount: 1 })).toBe("idle");
  });

  it("errors on a failed run and on a usage limit", () => {
    expect(resolveThreadStatus({ ...idle, runtime: runtime("failed") })).toBe("error");
    expect(
      resolveThreadStatus({
        ...idle,
        runtime: runtime("failed", { lastErrorClass: "usage_limit" }),
      }),
    ).toBe("error");
  });

  it("is done for a completion the user has not opened since", () => {
    const thread = {
      ...idle,
      runtime: runtime("completed"),
      latestRun: completedRun("completed", "2026-12-09T10:00:00.000Z"),
    };
    expect(resolveThreadStatus({ ...thread, lastVisitedAt: "2026-12-09T09:00:00.000Z" })).toBe(
      "done",
    );
    expect(resolveThreadStatus({ ...thread, lastVisitedAt: "2026-12-09T11:00:00.000Z" })).toBe(
      "idle",
    );
  });

  it("is idle after an interrupted run", () => {
    expect(
      resolveThreadStatus({
        ...idle,
        runtime: runtime("interrupted"),
        latestRun: completedRun("interrupted", "2026-12-09T10:00:00.000Z"),
        lastVisitedAt: "2026-12-09T09:00:00.000Z",
      }),
    ).toBe("idle");
  });
});
