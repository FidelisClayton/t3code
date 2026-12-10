import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";

import { agentFingerprint, tarefaFingerprint } from "../../supervisor/contract.ts";
import {
  agentLine,
  agentNowLine,
  isInProgress,
  MAX_SEGMENTS,
  rollupStatus,
  segmentsOf,
  tarefaLine,
  type AgentShell,
} from "./projects";
import { fromSnapshot, OFFLINE, type SupervisorState } from "./supervisor";

const NOW = "2026-12-09T12:00:00.000Z";
const iso = (ms: number) => DateTime.formatIso(DateTime.makeUnsafe(ms));
const daysAgo = (days: number) => iso(Date.parse(NOW) - days * 86_400_000);

// An idle agent last active three days ago; each test overrides what it exercises.
const agent = (patch: Partial<AgentShell> = {}): AgentShell =>
  ({
    environmentId: "env-1",
    id: "thread-1",
    projectId: "project-1",
    title: "Agente",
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
    createdAt: daysAgo(3),
    latestUserMessageAt: null,
    planProgress: undefined,
    ...patch,
  }) as AgentShell;

const waiting = agent({ hasPendingApprovals: true });
const working = agent({ runtime: { status: "running" } as AgentShell["runtime"] });
const failed = agent({
  latestRun: { status: "failed", completedAt: daysAgo(1) } as AgentShell["latestRun"],
  runtime: { status: "failed" } as AgentShell["runtime"],
});
const done = agent({
  latestRun: { status: "completed", completedAt: daysAgo(1) } as AgentShell["latestRun"],
  lastVisitedAt: daysAgo(2),
});

describe("rollupStatus", () => {
  it("rolls waiting plus working up to waiting", () => {
    expect(rollupStatus(["working", "waiting"])).toBe("waiting");
  });
  it("rolls failed plus done up to error", () => {
    expect(rollupStatus(["done", "error"])).toBe("error");
  });
  it("rolls all idle up to idle, and no agents too", () => {
    expect(rollupStatus(["idle", "idle"])).toBe("idle");
    expect(rollupStatus([])).toBe("idle");
  });
});

describe("isInProgress", () => {
  it("excludes an archived agent", () => {
    expect(isInProgress(agent({ archivedAt: daysAgo(1), hasPendingApprovals: true }), NOW)).toBe(
      false,
    );
  });
  it("excludes a settled agent", () => {
    expect(isInProgress(agent({ settledOverride: "settled", runtime: working.runtime }), NOW)).toBe(
      false,
    );
  });
  it("excludes a snoozed agent", () => {
    const later = iso(Date.parse(NOW) + 3_600_000);
    expect(isInProgress(agent({ snoozedUntil: later, createdAt: daysAgo(1) }), NOW)).toBe(false);
  });
  it("excludes an idle agent last active 8 days ago, keeps one from 6 days ago", () => {
    expect(isInProgress(agent({ createdAt: daysAgo(8) }), NOW)).toBe(false);
    expect(isInProgress(agent({ createdAt: daysAgo(6) }), NOW)).toBe(true);
  });
  it("keeps an agent waiting since 30 days ago", () => {
    expect(isInProgress(agent({ createdAt: daysAgo(30), hasPendingApprovals: true }), NOW)).toBe(
      true,
    );
  });
  it("keeps old working, failed and newly done agents", () => {
    const old = { createdAt: daysAgo(30) };
    expect(isInProgress({ ...working, ...old }, NOW)).toBe(true);
    expect(isInProgress({ ...failed, ...old }, NOW)).toBe(true);
    expect(isInProgress({ ...done, ...old }, NOW)).toBe(true);
  });
});

describe("segmentsOf", () => {
  it("caps 11 agents at 8 segments and +3, strongest status first", () => {
    const statuses = [
      ...Array.from({ length: 9 }, () => "idle" as const),
      "waiting" as const,
      "error" as const,
    ];
    const { shown, more } = segmentsOf(statuses);
    expect(MAX_SEGMENTS).toBe(8);
    expect(shown).toHaveLength(8);
    expect(more).toBe(3);
    expect(shown.slice(0, 2)).toEqual(["waiting", "error"]);
  });
  it("shows everything under the cap", () => {
    expect(segmentsOf(["done", "working"])).toEqual({ shown: ["working", "done"], more: 0 });
  });
});

describe("agentNowLine", () => {
  const withPlan = { planProgress: { completed: 1, total: 3, current: "Escrever testes" } };
  it("puts a pending approval before the plan step", () => {
    expect(agentNowLine({ ...waiting, ...withPlan })).toBe("Aguardando aprovação");
  });
  it("puts a pending question before the plan step", () => {
    expect(agentNowLine({ ...agent({ hasPendingUserInput: true }), ...withPlan })).toBe(
      "Aguardando sua resposta",
    );
  });
  it("uses the plan step when nothing waits", () => {
    expect(agentNowLine({ ...working, ...withPlan })).toBe("Escrever testes");
  });
  it("falls back to the latest run state", () => {
    expect(agentNowLine(working)).toBe("Trabalhando");
    expect(agentNowLine(failed)).toBe("Com erro");
    expect(agentNowLine(done)).toBe("Concluída");
  });
});

describe("agentNowLine with sub-agents", () => {
  it("counts the running sub-agents of a working orchestrator", () => {
    expect(agentNowLine({ ...working, runningSubagentCount: 3 })).toBe("3 sub-agentes trabalhando");
    expect(agentNowLine({ ...working, runningSubagentCount: 1 })).toBe("1 sub-agente trabalhando");
  });
  it("keeps the pending request line over the count", () => {
    expect(agentNowLine({ ...waiting, runningSubagentCount: 3 })).toBe("Aguardando aprovação");
  });
});

describe("supervisor lines", () => {
  const source = (patch: Record<string, unknown> = {}) => ({
    activityRunStatus: "running",
    latestRunId: "run-1",
    pendingRuntimeRequest: null,
    ...patch,
  });
  const runningAgent = (patch: Partial<AgentShell> = {}) =>
    ({ ...working, id: "thread-1", source: source(), ...patch }) as AgentShell;
  const supervisor = (fingerprint: string, text = "Corrigindo o filtro"): SupervisorState =>
    fromSnapshot({
      summaries: [
        {
          scope: "agent",
          id: "thread-1",
          threadId: "thread-1",
          text,
          fingerprint,
          updatedAt: 5000,
        },
      ],
      verdicts: [],
      transitions: [],
      recaps: [],
      focus: null,
      health: { connection: "conectado" },
    });
  const matching = supervisor(agentFingerprint(source() as never));

  it("shows the supervisor line of a running agent with its age", () => {
    expect(agentLine(runningAgent(), matching)).toEqual({
      now: "Corrigindo o filtro",
      nowSource: "supervisor",
      nowAt: 5000,
    });
  });
  it("shows the computed line once a request is pending, even with a row", () => {
    const pending = runningAgent({
      hasPendingApprovals: true,
      source: source({ pendingRuntimeRequest: { id: "req-1" } }) as never,
    });
    const state = supervisor(agentFingerprint(pending.source));
    expect(agentLine(pending, state)).toEqual({
      now: "Aguardando aprovação",
      nowSource: "computed",
      nowAt: null,
    });
  });
  it("shows the computed line of a failed agent", () => {
    const state = supervisor(agentFingerprint(source({ activityRunStatus: null }) as never));
    const line = agentLine(
      { ...failed, id: "thread-1", source: source({ activityRunStatus: null }) } as AgentShell,
      state,
    );
    expect(line).toEqual({ now: "Com erro", nowSource: "computed", nowAt: null });
  });
  it("ignores a row written for an older run", () => {
    const stale = supervisor(agentFingerprint(source({ latestRunId: "run-0" }) as never));
    expect(agentLine(runningAgent(), stale).nowSource).toBe("computed");
  });
  it("is computed everywhere while the supervisor is unreachable", () => {
    expect(agentLine(runningAgent(), { ...matching, connected: false }).nowSource).toBe("computed");
    expect(agentLine(runningAgent(), OFFLINE).now).toBe("Trabalhando");
  });
  it("shows a tarefa line only while the rollup and agent counts match", () => {
    const state = (fingerprint: string): SupervisorState =>
      fromSnapshot({
        summaries: [
          {
            scope: "tarefa",
            id: "p1",
            threadId: null,
            text: "Quase pronta",
            fingerprint,
            updatedAt: 7000,
          },
        ],
        verdicts: [],
        transitions: [],
        recaps: [],
        focus: null,
        health: { connection: "conectado" },
      });
    const fresh = state(tarefaFingerprint("working", ["working", "done"]));
    expect(tarefaLine("p1", "working", ["working", "done"], fresh)).toEqual({
      text: "Quase pronta",
      at: 7000,
    });
    expect(tarefaLine("p1", "working", ["working", "working"], fresh)).toBeNull();
  });
});
