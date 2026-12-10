import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";

import type { Focus, Verdict } from "../../supervisor/contract.ts";
import { focusActive, splitFocus } from "./focus";
import { groupInbox, type InboxEntry, type InboxShell } from "./inbox";

const START = Date.parse("2026-12-09T10:00:00.000Z");
const NOW = START + 5 * 60_000;
const block: Focus = { startedAt: START, endsAt: START + 25 * 60_000, endedAt: null };
const NEW = "2026-12-09T10:02:00.000Z";
const OLD = "2026-12-09T09:00:00.000Z";

const shell = (id: string, patch: Record<string, unknown> = {}, source = {}): InboxShell =>
  ({
    environmentId: "env",
    id,
    projectId: "tarefa",
    title: id,
    lineage: { parentThreadId: null, relationshipToParent: null, rootThreadId: id },
    archivedAt: null,
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    pendingSubagentRequest: null,
    modelSelection: { model: "m" },
    source: {
      activityRunStatus: null,
      creationSource: "app",
      pendingRuntimeRequest: null,
      ...source,
    },
    ...patch,
  }) as unknown as InboxShell;

const running = (id: string, patch: Record<string, unknown> = {}) =>
  shell(id, patch, { activityRunStatus: "running" });
const waiting = (id: string, patch: Record<string, unknown> = {}) =>
  shell(id, { hasPendingApprovals: true, ...patch }, { activityRunStatus: "running" });
const child = (id: string, patch: Record<string, unknown> = {}) =>
  running(id, {
    lineage: { parentThreadId: "orq", relationshipToParent: "subagent", rootThreadId: "orq" },
    ...patch,
  });
const waitingChild = (id: string) => ({
  ...child(id, { hasPendingApprovals: true }),
});
const orchestrator = (id = "orq", blockedOnThreadWait = false) =>
  shell(
    id,
    {},
    { tags: ["maestro-orquestrador"], activityRunStatus: "running", blockedOnThreadWait },
  );

const entry = (thread: string, id: string, createdAt = NEW, detail = "ls"): InboxEntry =>
  ({
    key: `env:${thread}:${id}`,
    environmentId: "env",
    threadId: thread,
    projectId: "tarefa",
    projectTitle: "Tarefa",
    threadTitle: thread,
    model: "m",
    subagent: false,
    request: {
      kind: "approval",
      approval: { requestId: id, requestKind: "command", createdAt, detail },
    },
  }) as unknown as InboxEntry;

const split = (
  entries: InboxEntry[],
  shells: InboxShell[],
  patch: Partial<Parameters<typeof splitFocus>[0]> = {},
) => {
  const result = splitFocus({
    entries,
    shells,
    focus: block,
    verdicts: {},
    triageAvailable: true,
    now: NOW,
    ...patch,
  });
  return { visible: result.visible.map((e) => e.key), held: result.held.map((e) => e.key) };
};

// A running peer keeps the tarefa busy so the stalled-tarefa rule does not apply.
const busy = running("busy");

describe("splitFocus", () => {
  it("shows everything without a block", () => {
    const entries = [entry("a", "r1")];
    const shells = [waiting("a"), busy];
    expect(split(entries, shells, { focus: null }).held).toEqual([]);
    expect(split(entries, shells, { focus: { ...block, endedAt: NOW } }).held).toEqual([]);
    expect(split(entries, shells, { now: block.endsAt }).held).toEqual([]);
  });

  it("holds a new request without a verdict and shows an older one", () => {
    const result = split([entry("a", "new"), entry("a", "old", OLD)], [waiting("a"), busy]);
    expect(result).toEqual({ visible: ["env:a:old"], held: ["env:a:new"] });
  });

  it("shows the requests of an orchestrator", () => {
    const orq = { ...orchestrator(), hasPendingApprovals: true } as InboxShell;
    expect(split([entry("orq", "r")], [orq, busy]).held).toEqual([]);
  });

  it("treats a thread with app-owned sub-agents as an orchestrator", () => {
    const parent = waiting("orq");
    expect(split([entry("orq", "r")], [parent, child("c1"), busy]).held).toEqual([]);
  });

  it("shows requests while every agent of the tarefa waits", () => {
    expect(split([entry("a", "r")], [waiting("a"), waiting("b")]).held).toEqual([]);
    expect(split([entry("a", "r")], [waiting("a"), busy]).held).toEqual(["env:a:r"]);
  });

  it("shows a sub-agent approval when the orchestrator only waits and no sibling runs", () => {
    const shells = [
      orchestrator("orq", true),
      waitingChild("c1"),
      child("c2", { hasPendingApprovals: true }),
      busy,
    ];
    expect(split([entry("c1", "r")], shells).held).toEqual([]);
  });

  it("holds the same approval while a sibling sub-agent runs", () => {
    const shells = [orchestrator("orq", true), waitingChild("c1"), child("c2"), busy];
    expect(split([entry("c1", "r")], shells).held).toEqual(["env:c1:r"]);
  });

  it("shows a sub-agent request when the orchestrator is blocked on a thread wait and nothing else runs", () => {
    const shells = [orchestrator("orq", true), waitingChild("c1")];
    expect(split([entry("c1", "r")], shells).held).toEqual([]);
  });

  it("holds a sub-agent request while the orchestrator is actively working", () => {
    const shells = [orchestrator("orq", false), waitingChild("c1")];
    expect(split([entry("c1", "r")], shells).held).toEqual(["env:c1:r"]);
  });

  it("lets an urgent or failed verdict release a held request", () => {
    const entries = [entry("a", "u"), entry("a", "f"), entry("a", "n")];
    const verdict = (requestId: string, v: Verdict["verdict"]): [string, Verdict] => [
      requestId,
      { requestId, threadId: "a", verdict: v, updatedAt: 0 },
    ];
    const verdicts = Object.fromEntries([
      verdict("u", "urgent"),
      verdict("f", "failed"),
      verdict("n", "not-urgent"),
    ]);
    expect(split(entries, [waiting("a"), busy], { verdicts })).toEqual({
      visible: ["env:a:u", "env:a:f"],
      held: ["env:a:n"],
    });
  });

  it("holds nothing while triage is unavailable", () => {
    expect(split([entry("a", "r")], [waiting("a"), busy], { triageAvailable: false }).held).toEqual(
      [],
    );
  });

  it("dates a request the detail has not loaded from its shell", () => {
    const open = {
      ...entry("a", "open"),
      request: { kind: "open" },
    } as unknown as InboxEntry;
    const at = (iso: string) => ({
      ...waiting("a"),
      source: {
        activityRunStatus: "running",
        pendingRuntimeRequest: { createdAt: DateTime.makeUnsafe(iso) },
      },
    });
    expect(split([open], [at(NEW) as InboxShell, busy]).held).toEqual(["env:a:open"]);
    expect(split([open], [at(OLD) as InboxShell, busy]).held).toEqual([]);
  });

  it("releases an open request whose shell's pending id has an urgent or failed verdict", () => {
    const open = () =>
      ({ ...entry("a", "open"), request: { kind: "open" } }) as unknown as InboxEntry;
    const at = (id: string) =>
      ({
        ...waiting("a"),
        source: {
          activityRunStatus: "running",
          pendingRuntimeRequest: { id, createdAt: DateTime.makeUnsafe(NEW) },
        },
      }) as unknown as InboxShell;
    const verdicts = (requestId: string, verdict: Verdict["verdict"]) => ({
      [requestId]: { requestId, threadId: "a", verdict, updatedAt: 0 } as Verdict,
    });
    for (const verdict of ["urgent", "failed"] as const) {
      expect(split([open()], [at("p"), busy], { verdicts: verdicts("p", verdict) }).held).toEqual(
        [],
      );
    }
    expect(split([open()], [at("p"), busy]).held).toEqual(["env:a:open"]);
  });

  it("holds a plain agent's request while the tarefa's orchestrator is working", () => {
    expect(split([entry("a", "r")], [waiting("a"), orchestrator()]).held).toEqual(["env:a:r"]);
  });

  it("never groups a held approval with a visible identical one", () => {
    const { visible, held } = splitFocus({
      entries: [entry("a", "old", OLD, "rm x"), entry("b", "new", NEW, "rm x")],
      shells: [waiting("a"), waiting("b", { projectId: "tarefa" }), busy],
      focus: block,
      verdicts: {},
      triageAvailable: true,
      now: NOW,
    });
    expect(held.map((e) => e.key)).toEqual(["env:b:new"]);
    const items = groupInbox(visible);
    expect(items).toHaveLength(1);
    expect(items[0]!.members).toHaveLength(1);
  });
});

describe("badge", () => {
  it("counts a group once and leaves held requests out", () => {
    const { visible } = split3();
    expect(groupInbox(visible)).toHaveLength(1);
  });
});

function split3() {
  return splitFocus({
    entries: [
      entry("a", "r1", OLD, "rm x"),
      entry("b", "r2", OLD, "rm x"),
      entry("c", "r3", NEW, "ls"),
    ],
    shells: [waiting("a"), waiting("b"), waiting("c"), busy],
    focus: block,
    verdicts: {},
    triageAvailable: true,
    now: NOW,
  });
}

describe("focusActive", () => {
  it("is false once the block ended or its time ran out", () => {
    expect(focusActive(block, NOW)).toBe(true);
    expect(focusActive({ ...block, endedAt: NOW }, NOW)).toBe(false);
    expect(focusActive(block, block.endsAt)).toBe(false);
    expect(focusActive(null, NOW)).toBe(false);
  });
});
