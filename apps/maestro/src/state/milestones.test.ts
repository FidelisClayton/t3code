// oxlint-disable effecttsgo/global-date -- Test fixtures read the wall clock directly.
import { describe, expect, it } from "vite-plus/test";

import { deriveMilestones, MILESTONE_WINDOW_MS } from "./milestones";
import type { AgentShell } from "./projects";

const NOW = Date.parse("2026-12-09T12:00:00.000Z");
const MIN = 60_000;
const iso = (ago: number) => new Date(NOW - ago).toISOString();

type Run = "completed" | "failed" | "running" | "waiting";
const shell = (
  id: string,
  opts: { run?: Run | null; runId?: string; ago?: number; parent?: string; tags?: string[] } = {},
): AgentShell => {
  const { run = "completed", runId = "r1", ago = 5 * MIN, parent, tags } = opts;
  const active = run === "running";
  return {
    environmentId: "env",
    id,
    projectId: "p",
    title: id,
    hasPendingApprovals: run === "waiting",
    hasPendingUserInput: false,
    pendingSubagentRequest: null,
    runtime: active ? { status: "running" } : run === "failed" ? { status: "failed" } : null,
    latestRun:
      run === null
        ? null
        : {
            runId,
            status: run,
            requestedAt: null,
            startedAt: iso(ago + MIN),
            completedAt: active || run === "waiting" ? null : iso(ago),
            assistantMessageId: null,
          },
    lastVisitedAt: iso(0),
    pendingBackgroundTasks: [],
    archivedAt: null,
    settledOverride: null,
    snoozedUntil: null,
    snoozedAt: null,
    createdAt: iso(60 * MIN),
    latestUserMessageAt: null,
    planProgress: null,
    runningSubagentCount: 0,
    source: {
      tags,
      creationSource: "app",
      lineage: {
        parentThreadId: parent ?? null,
        relationshipToParent: parent ? "subagent" : null,
        rootThreadId: parent ?? id,
      },
      modelSelection: { model: "m" },
    },
  } as unknown as AgentShell;
};

const orq = (opts: Parameters<typeof shell>[1] = {}) =>
  shell("orq", { tags: ["maestro-orquestrador"], ...opts });
const derive = (
  shells: AgentShell[],
  extra: { summaries?: Record<string, never>; dismissed?: string[] } = {},
) =>
  deriveMilestones({
    shells,
    summaries: extra.summaries ?? {},
    dismissed: new Set(extra.dismissed),
    now: NOW,
  });
const kinds = (list: ReturnType<typeof derive>) => list.map((m) => `${m.kind}:${m.threadId}`);

describe("deriveMilestones", () => {
  it("makes parte-pronta from a finished child, with the summary or a default", () => {
    const summary = { text: "Migrou o schema." } as never;
    const withSummary = derive([orq({ run: "running" }), shell("a", { parent: "orq" })], {
      summaries: { "part:a": summary },
    });
    expect(withSummary).toMatchObject([{ kind: "parte-pronta", text: "Migrou o schema." }]);
    const plain = derive([orq({ run: "running" }), shell("a", { parent: "orq" })]);
    expect(plain[0]).toMatchObject({ text: "Terminou.", partTitle: "a", id: "parte-pronta:a:r1" });
  });

  it("makes parte-falhou from a failed child", () => {
    const list = derive([orq({ run: "running" }), shell("a", { parent: "orq", run: "failed" })]);
    expect(list).toMatchObject([{ kind: "parte-falhou", text: "Falhou." }]);
  });

  it("makes none for a waiting or running child", () => {
    const list = derive([
      orq({ run: "running" }),
      shell("a", { parent: "orq", run: "waiting" }),
      shell("b", { parent: "orq", run: "running" }),
    ]);
    expect(list).toEqual([]);
  });

  it("makes objetivo-concluido when the orchestrator is idle and every child is terminal", () => {
    const list = derive([
      orq(),
      shell("a", { parent: "orq" }),
      shell("b", { parent: "orq", run: "failed", ago: MIN }),
    ]);
    expect(kinds(list)).toContain("objetivo-concluido:orq");
    expect(list.find((m) => m.kind === "objetivo-concluido")).toMatchObject({
      text: "Todas as partes terminaram.",
      at: NOW - MIN,
    });
  });

  it("holds the objetivo back while a child works or the orchestrator runs", () => {
    const working = derive([orq(), shell("a", { parent: "orq", run: "running" })]);
    expect(kinds(working)).not.toContain("objetivo-concluido:orq");
    const busy = derive([orq({ run: "running" }), shell("a", { parent: "orq" })]);
    expect(kinds(busy)).not.toContain("objetivo-concluido:orq");
  });

  it("filters dismissed ids and anything older than 24 h", () => {
    const shells = [orq({ run: "running" }), shell("a", { parent: "orq" })];
    expect(derive(shells, { dismissed: ["parte-pronta:a:r1"] })).toEqual([]);
    const old = [
      orq({ run: "running" }),
      shell("a", { parent: "orq", ago: MILESTONE_WINDOW_MS + MIN }),
    ];
    expect(derive(old)).toEqual([]);
  });

  it("gives a new run a new id", () => {
    const first = derive([orq({ run: "running" }), shell("a", { parent: "orq", runId: "r1" })]);
    const second = derive([orq({ run: "running" }), shell("a", { parent: "orq", runId: "r2" })]);
    expect(first[0]!.id).not.toBe(second[0]!.id);
  });
});
