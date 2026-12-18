// oxlint-disable effecttsgo/global-date -- Test fixtures read the wall clock directly.
import { describe, expect, it } from "vite-plus/test";

import { agentFingerprint, type Transition } from "../../supervisor/contract.ts";
import {
  buildOrchestration,
  findOrchestrators,
  isOrchestratorShell,
  orchestrationEvents,
  subagentParentIds,
  ORCHESTRATOR_TAG,
  type OrchSubagent,
} from "./orchestration";
import type { AgentShell } from "./projects";
import { fromSnapshot, OFFLINE } from "./supervisor";

const NOW = Date.parse("2026-12-10T12:00:00.000Z");
const min = (m: number) => NOW + m * 60_000;

interface Patch {
  readonly parent?: string;
  readonly native?: boolean;
  readonly tags?: ReadonlyArray<string>;
  readonly status?: "working" | "waiting" | "failed" | "done" | "queued";
  readonly archived?: boolean;
  readonly startedAt?: number;
  readonly completedAt?: number;
}

// A shell with just the fields the tree reads; `status` picks one of the phase 2 statuses.
const shell = (id: string, patch: Patch = {}): AgentShell => {
  const status = patch.status ?? "done";
  return {
    environmentId: "env",
    id,
    projectId: "p",
    title: `Título ${id}`,
    hasPendingApprovals: status === "waiting",
    hasPendingUserInput: false,
    pendingSubagentRequest: null,
    runtime:
      status === "working"
        ? { status: "running" }
        : status === "failed"
          ? { status: "failed" }
          : null,
    latestRun:
      status === "queued"
        ? null
        : {
            status: status === "failed" ? "failed" : "completed",
            startedAt:
              patch.startedAt === undefined ? null : new Date(patch.startedAt).toISOString(),
            completedAt:
              patch.completedAt === undefined ? null : new Date(patch.completedAt).toISOString(),
          },
    lastVisitedAt: "2026-12-10T11:59:00.000Z",
    pendingBackgroundTasks: [],
    archivedAt: patch.archived ? "2026-12-10T10:00:00.000Z" : null,
    settledOverride: null,
    snoozedUntil: null,
    snoozedAt: null,
    createdAt: new Date(NOW - 3_600_000).toISOString(),
    latestUserMessageAt: null,
    planProgress: undefined,
    source: {
      id,
      lineage: {
        parentThreadId: patch.parent ?? null,
        relationshipToParent: patch.parent === undefined ? null : "subagent",
        rootThreadId: "orq",
      },
      creationSource: patch.native ? "provider" : "mcp",
      tags: patch.tags ?? [],
      modelSelection: { instanceId: "claudeAgent", model: "sonnet" },
      activityRunStatus: null,
      latestRunId: status === "queued" ? null : "run",
      pendingRuntimeRequest: null,
    },
  } as unknown as AgentShell;
};

const orq = (patch: Patch = {}) => shell("orq", { tags: [ORCHESTRATOR_TAG], ...patch });
const build = (
  shells: ReadonlyArray<AgentShell>,
  extra: {
    archived?: ReadonlyArray<OrchSubagent>;
    transitions?: ReadonlyArray<Transition>;
  } = {},
) =>
  buildOrchestration({
    root: shells.find((s) => s.id === "orq")!,
    shells,
    archived: extra.archived ?? [],
    transitions: extra.transitions ?? [],
    supervisor: OFFLINE,
    now: NOW,
  });
const byId = (tree: ReturnType<typeof build>, id: string) => tree.nodes.find((n) => n.id === id);
const tr = (id: number, threadId: string, kind: Transition["kind"], at: number): Transition => ({
  id,
  threadId,
  tarefaId: "p",
  at,
  kind,
  requestId: null,
});

describe("buildOrchestration", () => {
  it("builds one column per delegated child, in start order, with each state", () => {
    const tree = build([
      orq({ status: "working" }),
      shell("b", { parent: "orq", status: "working", startedAt: min(-20) }),
      shell("a", { parent: "orq", status: "done", startedAt: min(-50), completedAt: min(-30) }),
    ]);
    expect(tree.columns).toEqual(["Título a", "Título b"]);
    expect(byId(tree, "a")).toMatchObject({
      column: 0,
      depth: 1,
      state: "done",
      kind: "delegated",
    });
    expect(byId(tree, "b")).toMatchObject({ column: 1, state: "working", model: "sonnet" });
    expect(byId(tree, "orq")).toMatchObject({ kind: "orchestrator", depth: 0, parentId: null });
  });

  it("shows a child that never ran as na fila", () => {
    const tree = build([orq(), shell("a", { parent: "orq", status: "queued" })]);
    expect(byId(tree, "a")).toMatchObject({ state: "queued", line: "Na fila" });
  });

  it("renders a child known only from the orchestrator's subagents greyed", () => {
    const tree = build([orq()], {
      archived: [
        {
          id: "s1",
          childThreadId: "gone",
          origin: "app_owned",
          title: "Parte arquivada",
          model: "haiku",
          status: "completed",
          startedAt: min(-40),
          completedAt: min(-10),
          progress: null,
        },
      ],
    });
    expect(byId(tree, "gone")).toMatchObject({
      kind: "archived",
      title: "Parte arquivada",
      state: "done",
      model: "haiku",
      durationMs: 30 * 60_000,
    });
    expect(tree.columns).toEqual(["Parte arquivada"]);
  });

  it("does not list a subagent that is already a family thread twice", () => {
    const tree = build([orq(), shell("a", { parent: "orq" })], {
      archived: [
        {
          id: "s1",
          childThreadId: "a",
          origin: "app_owned",
          title: "A",
          model: null,
          status: "completed",
          startedAt: null,
          completedAt: null,
          progress: null,
        },
      ],
    });
    expect(tree.nodes.filter((n) => n.id === "a")).toHaveLength(1);
  });

  it("collapses native sub-agents under one child into one row", () => {
    const tree = build([
      orq(),
      shell("a", { parent: "orq" }),
      shell("n1", { parent: "a", native: true, status: "done" }),
      shell("n2", { parent: "a", native: true, status: "working" }),
      shell("n3", { parent: "a", native: true, status: "done" }),
    ]);
    const group = tree.nodes.find((n) => n.kind === "native-group");
    expect(group).toMatchObject({
      title: "3 sub-agentes nativos",
      parentId: "a",
      depth: 2,
      state: "working",
    });
    expect(tree.nodes.some((n) => n.id === "n1")).toBe(false);
  });

  it("stops after depth 3", () => {
    const tree = build([
      orq(),
      shell("a", { parent: "orq" }),
      shell("b", { parent: "a" }),
      shell("c", { parent: "b" }),
      shell("d", { parent: "c" }),
    ]);
    expect(tree.nodes.map((n) => n.id)).toEqual(["orq", "a", "b", "c"]);
    expect(byId(tree, "c")?.depth).toBe(3);
  });

  it("spans a node's first run start to its last run end", () => {
    const tree = build(
      [
        orq(),
        shell("a", { parent: "orq", status: "done", startedAt: min(-10), completedAt: min(-5) }),
      ],
      {
        transitions: [
          tr(1, "a", "run-started", min(-60)),
          tr(2, "a", "run-completed", min(-50)),
          tr(3, "a", "run-started", min(-10)),
          tr(4, "a", "run-completed", min(-5)),
        ],
      },
    );
    expect(byId(tree, "a")?.durationMs).toBe(55 * 60_000);
  });

  it("runs a working node to now", () => {
    const tree = build([
      orq(),
      shell("a", { parent: "orq", status: "working", startedAt: min(-12) }),
    ]);
    expect(byId(tree, "a")?.durationMs).toBe(12 * 60_000);
  });

  it("opens the Caixa for a waiting node and the conversation otherwise", () => {
    const tree = build([
      orq(),
      shell("w", { parent: "orq", status: "waiting" }),
      shell("d", { parent: "orq", status: "done" }),
    ]);
    expect(byId(tree, "w")?.opens).toBe("caixa");
    expect(byId(tree, "d")?.opens).toBe("conversa");
  });

  it("uses a fresh supervisor line for a working node", () => {
    const working = shell("a", { parent: "orq", status: "working" });
    const supervisor = fromSnapshot({
      summaries: [
        {
          scope: "agent",
          id: "a",
          threadId: "a",
          text: "Escrevendo os testes",
          fingerprint: agentFingerprint(working.source),
          updatedAt: 1,
        },
      ],
      verdicts: [],
      transitions: [],
      recaps: [],
      focus: null,
      health: { connection: "conectado" },
    });
    const tree = buildOrchestration({
      root: orq(),
      shells: [orq(), working],
      archived: [],
      transitions: [],
      supervisor,
      now: NOW,
    });
    expect(byId(tree, "a")?.line).toBe("Escrevendo os testes");
  });
});

describe("isOrchestratorShell", () => {
  it("is true for the tag and for the parent of an app-owned subagent only", () => {
    const tagged = shell("t", { tags: [ORCHESTRATOR_TAG] });
    const parent = shell("p1");
    const native = shell("n", { parent: "plain", native: true });
    const plain = shell("plain");
    const all = [tagged, parent, shell("c1", { parent: "p1" }), native, plain];
    const parents = subagentParentIds(all);
    expect(all.map((s) => isOrchestratorShell(s, parents))).toEqual([
      true,
      true,
      false,
      false,
      false,
    ]);
  });
});

describe("findOrchestrators", () => {
  it("recognizes the tag, and a thread with an app-owned child", () => {
    const tagged = shell("t", { tags: [ORCHESTRATOR_TAG] });
    const parent = shell("p1");
    const child = shell("c1", { parent: "p1" });
    const native = shell("n", { parent: "plain", native: true });
    const plain = shell("plain");
    expect(findOrchestrators([tagged, parent, child, native, plain], "p").map((s) => s.id)).toEqual(
      ["t", "p1"],
    );
  });

  it("ignores archived threads and other tarefas", () => {
    const archived = shell("a", { tags: [ORCHESTRATOR_TAG], archived: true });
    expect(findOrchestrators([archived], "p")).toEqual([]);
    expect(findOrchestrators([shell("t", { tags: [ORCHESTRATOR_TAG] })], "other")).toEqual([]);
  });
});

describe("orchestrationEvents", () => {
  const titles = new Map([
    ["orq", "Orquestrador"],
    ["a", "Tabela"],
  ]);
  it("lists family transitions newest first in pt-BR and skips other threads", () => {
    const events = orchestrationEvents({
      rootId: "orq",
      titles,
      transitions: [
        tr(1, "a", "run-started", 10),
        tr(2, "other", "run-started", 15),
        tr(3, "a", "request-opened", 20),
        tr(4, "a", "run-completed", 30),
        tr(5, "orq", "run-failed", 40),
      ],
    });
    expect(events.map((e) => e.text)).toEqual([
      "Orquestrador falhou",
      "Sub-agente Tabela concluiu",
      "Sub-agente Tabela pediu aprovação",
      "Sub-agente Tabela começou",
    ]);
  });
});
