import type { PendingThreadRequests } from "@t3tools/client-runtime/state/thread-requests";
import { describe, expect, it } from "vite-plus/test";

import {
  buildInboxEntries,
  groupInbox,
  inboxThreads,
  type InboxEntry,
  type InboxShell,
} from "./inbox";

// A top-level thread that waits on nothing; each test overrides what it exercises.
const shell = (id: string, patch: Record<string, unknown> = {}): InboxShell =>
  ({
    environmentId: "env-1",
    id,
    projectId: "project-root",
    title: `Thread ${id}`,
    lineage: { parentThreadId: null, relationshipToParent: null, rootThreadId: id },
    archivedAt: null,
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    pendingSubagentRequest: null,
    modelSelection: { model: "claude-opus" },
    source: { pendingRuntimeRequest: null, creationSource: "app" },
    ...patch,
  }) as unknown as InboxShell;

const subagent = (id: string, patch: Record<string, unknown> = {}) =>
  shell(id, {
    projectId: "project-child",
    lineage: { parentThreadId: "root", relationshipToParent: "subagent", rootThreadId: "root" },
    ...patch,
  });

const userOnly = { source: { pendingRuntimeRequest: { kind: "user_input", userOnly: true } } };
const ordinaryQuestion = { source: { pendingRuntimeRequest: { kind: "user_input" } } };

const approval = (requestId: string, createdAt = "2026-12-09T10:00:00.000Z") =>
  ({ requestId, createdAt }) as PendingThreadRequests["approvals"][number];

const titleOf = (_env: string, projectId: string) => `Tarefa ${projectId}`;
const entriesFor = (
  shells: ReadonlyArray<InboxShell>,
  pending: Record<string, PendingThreadRequests | null>,
) =>
  buildInboxEntries(inboxThreads(shells), (ref) => pending[ref.threadId] ?? null, titleOf as never);

describe("inboxThreads", () => {
  it("lists top-level threads that wait on an approval or a question", () => {
    const threads = inboxThreads([
      shell("a", { hasPendingApprovals: true }),
      shell("b", { hasPendingUserInput: true }),
      shell("c"),
    ]);
    expect(threads.map((thread) => thread.ref.threadId)).toEqual(["a", "b"]);
  });

  it("skips archived threads", () => {
    expect(
      inboxThreads([shell("a", { hasPendingApprovals: true, archivedAt: "2026-12-01T00:00:00Z" })]),
    ).toEqual([]);
  });

  it("lists a subagent's approval while its root carries the flag", () => {
    const threads = inboxThreads([
      shell("root", { pendingSubagentRequest: "approval" }),
      subagent("child", { hasPendingApprovals: true }),
    ]);
    expect(threads.map((thread) => thread.ref.threadId)).toEqual(["child"]);
  });

  it("lists a subagent's user-only question", () => {
    const threads = inboxThreads([
      shell("root", { pendingSubagentRequest: "user_input" }),
      subagent("child", { hasPendingUserInput: true, ...userOnly }),
    ]);
    expect(threads.map((thread) => thread.ref.threadId)).toEqual(["child"]);
  });

  it("neither lists nor counts a subagent's ordinary question", () => {
    expect(
      inboxThreads([
        shell("root"),
        subagent("child", { hasPendingUserInput: true, ...ordinaryQuestion }),
      ]),
    ).toEqual([]);
  });

  it("ignores a subagent whose root carries no flag", () => {
    expect(inboxThreads([shell("root"), subagent("child", { hasPendingApprovals: true })])).toEqual(
      [],
    );
  });
});

describe("buildInboxEntries", () => {
  it("groups a subagent approval under the root thread's project", () => {
    const entries = entriesFor(
      [
        shell("root", { pendingSubagentRequest: "approval" }),
        subagent("child", { hasPendingApprovals: true }),
      ],
      { child: { approvals: [approval("r1")], userInputs: [] } },
    );
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      threadId: "child",
      projectId: "project-root",
      projectTitle: "Tarefa project-root",
      subagent: true,
      request: { kind: "approval" },
    });
  });

  it("attaches the stored context to its request, and none to an open entry", () => {
    const flagged = [
      shell("a", { hasPendingApprovals: true }),
      shell("b", { hasPendingApprovals: true }),
    ];
    const entries = buildInboxEntries(
      inboxThreads(flagged),
      (ref) => (ref.threadId === "a" ? { approvals: [approval("r1")], userInputs: [] } : null),
      titleOf as never,
      (requestId) => (requestId === "r1" ? "Rodava os testes e pede para apagar o cache." : null),
    );
    expect(entries.map((entry) => entry.context ?? null)).toEqual([
      "Rodava os testes e pede para apagar o cache.",
      null,
    ]);
  });

  it("yields one open-the-conversation entry when the detail has no matching request", () => {
    const flagged = [shell("a", { hasPendingApprovals: true })];
    for (const detail of [null, { approvals: [], userInputs: [] }]) {
      const entries = entriesFor(flagged, { a: detail });
      expect(entries.map((entry) => entry.request.kind)).toEqual(["open"]);
    }
  });

  it("drops a request that left the detail", () => {
    const flagged = [shell("a", { hasPendingApprovals: true })];
    const both = { approvals: [approval("r1"), approval("r2")], userInputs: [] };
    expect(entriesFor(flagged, { a: both }).map((entry) => entry.key)).toEqual([
      "env-1\u0000a:r1",
      "env-1\u0000a:r2",
    ]);
    const one = { approvals: [approval("r2")], userInputs: [] };
    expect(entriesFor(flagged, { a: one }).map((entry) => entry.key)).toEqual(["env-1\u0000a:r2"]);
  });

  it("orders a thread's requests oldest first", () => {
    const late = approval("late", "2026-12-09T11:00:00.000Z");
    const early = approval("early", "2026-12-09T09:00:00.000Z");
    const entries = entriesFor([shell("a", { hasPendingApprovals: true })], {
      a: { approvals: [late, early], userInputs: [] },
    });
    expect(entries.map((entry) => entry.key)).toEqual(["env-1\u0000a:early", "env-1\u0000a:late"]);
  });
});

describe("groupInbox", () => {
  const entry = (
    id: string,
    patch: {
      project?: string;
      detail?: string | undefined;
      approval?: Record<string, unknown>;
    } = {},
  ): InboxEntry =>
    ({
      key: `env-1:${id}:r`,
      environmentId: "env-1",
      threadId: id,
      projectId: patch.project ?? "p1",
      request: {
        kind: "approval",
        approval: {
          requestId: `r-${id}`,
          requestKind: "command",
          detail: "detail" in patch ? patch.detail : "rm -rf dist",
          options: [{ decision: "decline" }, { decision: "accept" }],
          ...patch.approval,
        },
      },
    }) as unknown as InboxEntry;
  const sizes = (entries: ReadonlyArray<InboxEntry>, settled?: Set<string>) =>
    groupInbox(entries, settled).map((item) => item.members.length);

  it("groups identical approvals of one tarefa and keeps singles apart", () => {
    expect(sizes([entry("a"), entry("b"), entry("c", { detail: "ls" })])).toEqual([2, 1]);
  });

  it("does not group across tarefas", () => {
    expect(sizes([entry("a"), entry("b", { project: "p2" })])).toEqual([1, 1]);
  });

  it("treats rm -rf dist and rm -rf ../dist as different", () => {
    expect(sizes([entry("a"), entry("b", { detail: "rm -rf ../dist" })])).toEqual([1, 1]);
  });

  it("ignores only leading and trailing whitespace", () => {
    expect(sizes([entry("a"), entry("b", { detail: "  rm -rf dist\n" })])).toEqual([2]);
    expect(
      sizes([
        entry("a", { detail: "echo ok\nrm -rf ~" }),
        entry("b", { detail: "echo ok rm -rf ~" }),
      ]),
    ).toEqual([1, 1]);
  });

  it("keeps different pushHooks, fullAccessOverride, reason or offered decisions apart", () => {
    expect(sizes([entry("a"), entry("b", { approval: { pushHooks: { hooks: [] } } })])).toEqual([
      1, 1,
    ]);
    expect(
      sizes([entry("a"), entry("b", { approval: { fullAccessOverride: "ask_rule" } })]),
    ).toEqual([1, 1]);
    expect(sizes([entry("a"), entry("b", { approval: { reason: "why" } })])).toEqual([1, 1]);
    expect(
      sizes([entry("a"), entry("b", { approval: { options: [{ decision: "accept" }] } })]),
    ).toEqual([1, 1]);
  });

  it("never groups approvals without detail", () => {
    expect(sizes([entry("a", { detail: undefined }), entry("b", { detail: undefined })])).toEqual([
      1, 1,
    ]);
  });

  it("splits members already answered from a later identical request", () => {
    const entries = [entry("a"), entry("b"), entry("c")];
    expect(sizes(entries, new Set([entries[0]!.key, entries[1]!.key]))).toEqual([2, 1]);
  });
});
