// oxlint-disable t3code/no-mock-soup-in-tests -- This test stubs the live T3 server connection and state hooks, which a browser test cannot run.
import type { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import * as DateTime from "effect/DateTime";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { render } from "../../test/render";
import type { AgentView, ProjectView } from "~/state/projects";
import type { ThreadView, TimelineRow } from "~/state/thread";
import { Tarefa } from "./Tarefa";

const env = "env" as EnvironmentId;
const projectId = "p" as ProjectId;

const mocks = vi.hoisted(() => ({
  project: { current: null as unknown },
  threads: { current: {} as Record<string, unknown> },
  plans: { current: {} as Record<string, unknown> },
  sendMessage: vi.fn(),
  interruptThread: vi.fn(),
  respondToApproval: vi.fn(),
  respondToUserInput: vi.fn(),
  startThread: vi.fn(),
  orchestrators: { current: [] as Array<{ id: string; title: string }> },
  subagentTitle: { current: null as string | null },
}));

vi.mock("~/state/projects", async (original) => ({
  ...(await original<typeof import("~/state/projects")>()),
  useProject: () => mocks.project.current,
}));
vi.mock("~/state/orchestration", () => ({
  useOrchestrators: () => mocks.orchestrators.current,
  useSubagentTitle: () => mocks.subagentTitle.current,
}));
vi.mock("~/screens/Orquestracao", () => ({
  Orquestracao: (props: { orchestratorId: string | null }) => (
    <p>Orquestração de {props.orchestratorId}</p>
  ),
}));
vi.mock("~/state/shell", async (original) => ({
  ...(await original<typeof import("~/state/shell")>()),
  useSidebar: () => ({ ready: true, projects: [] }),
}));
vi.mock("~/state/thread", async (original) => ({
  ...(await original<typeof import("~/state/thread")>()),
  useThread: (ref: { threadId: string }) => mocks.threads.current[ref.threadId],
  useMarkThreadSeen: () => {},
}));
vi.mock("~/screens/Revisao", () => ({
  Revisao: (props: { agentId: string | null }) => <p>Revisão de {props.agentId}</p>,
}));
vi.mock("~/state/plans", () => ({
  usePlan: (ref: { threadId: string } | null) =>
    ref ? (mocks.plans.current[ref.threadId] ?? null) : null,
}));
vi.mock("~/state/commands", () => ({
  sendMessage: mocks.sendMessage,
  interruptThread: mocks.interruptThread,
  respondToApproval: mocks.respondToApproval,
  respondToUserInput: mocks.respondToUserInput,
  startThread: mocks.startThread,
}));
vi.mock("~/state/providers", async (importActual) => ({
  ...(await importActual<typeof import("~/state/providers")>()),
  providerDisplayName: (id: string) => (id === "claudeAgent" ? "Claude" : id),
  useProviders: () => [
    {
      instanceId: "claudeAgent",
      name: "Claude",
      available: true,
      setupHint: null,
      models: [{ slug: "opus", name: "Opus", isDefault: true }],
      supportedRuntimeModes: [],
    },
  ],
}));

const agent = (id: string, title: string, status: AgentView["status"] = "working"): AgentView => ({
  environmentId: env,
  id: id as ThreadId,
  projectId,
  title,
  status,
  now: "",
  nowSource: "computed" as const,
  nowAt: null,
  lastRunAt: null,
  latestActivityAt: "2026-12-09T10:00:00.000Z",
  model: "opus",
  planProgress: null,
});

function setProject(agents: AgentView[]) {
  mocks.project.current = {
    project: { environmentId: env, id: projectId, title: "Proj", workspaceRoot: "/x" },
    status: "working",
    agents,
    segments: { shown: [], more: 0 },
    line: null,
  } satisfies ProjectView;
}

const at = (iso: string) => DateTime.makeUnsafe(iso);
const row = (id: string, item: Record<string, unknown>): TimelineRow =>
  ({
    position: 0,
    visibility: "local",
    sourceThreadId: "t",
    sourceItemId: id,
    item: {
      startedAt: at("2026-12-09T10:00:00Z"),
      completedAt: at("2026-12-09T10:00:05Z"),
      updatedAt: at("2026-12-09T10:00:05Z"),
      status: "completed",
      ...item,
    },
  }) as unknown as TimelineRow;
const command = (id: string, input: string, output: string) =>
  row(id, { type: "command_execution", input, output, exitCode: 0 });
const assistant = (id: string, text: string) =>
  row(id, { type: "assistant_message", text, streaming: false });

function thread(overrides: Partial<ThreadView> = {}): ThreadView {
  return {
    load: "ready",
    connection: "connected",
    error: null,
    summary: {
      environmentId: env,
      id: "a1" as ThreadId,
      projectId,
      title: "Agente um",
      status: "idle",
      running: false,
      error: null,
      latestActivityAt: "",
      providerInstanceId: "claudeAgent",
    },
    rows: [],
    pending: { approvals: [], userInputs: [] },
    ...overrides,
  };
}

const ui = (
  props: { threadId?: string | null; tab?: "conversa" | "plano" | "revisao" | "orquestracao" } = {},
) => (
  <Tarefa
    environmentId={env}
    projectId={projectId}
    tab={props.tab ?? "conversa"}
    threadId={(props.threadId ?? null) as ThreadId | null}
    newThread={false}
    onNewThread={vi.fn()}
    onThreadCreated={vi.fn()}
    onCancelNewThread={vi.fn()}
  />
);

// Holds "Nova conversa" like App does: tied to the route it was opened on.
function Harness({ threadId }: { threadId: string }) {
  const [at, setAt] = useState<string | null>(null);
  return (
    <Tarefa
      environmentId={env}
      projectId={projectId}
      tab="conversa"
      threadId={threadId as ThreadId}
      newThread={at === threadId}
      onNewThread={() => setAt(threadId)}
      onThreadCreated={vi.fn()}
      onCancelNewThread={() => setAt(null)}
    />
  );
}

beforeEach(() => {
  window.location.hash = "";
  mocks.orchestrators.current = [];
  mocks.subagentTitle.current = null;
  for (const fn of [
    mocks.sendMessage,
    mocks.interruptThread,
    mocks.respondToApproval,
    mocks.startThread,
  ]) {
    fn.mockReset();
    fn.mockResolvedValue({ ok: true, value: { threadId: "new" } });
  }
  mocks.threads.current = {
    a1: thread(),
    a2: thread({ rows: [assistant("m", "resposta do segundo")] }),
  };
  mocks.plans.current = { a1: { proposedPlan: null, steps: [], progress: null } };
  setProject([agent("a1", "Agente um"), agent("a2", "Agente dois", "waiting")]);
});

describe("Tarefa orchestration", () => {
  it("has no Orquestração tab without an orchestrator", async () => {
    await using screen = await render(ui({ threadId: "a1" }));
    await expect.element(screen.getByRole("tab", { name: "Revisão" })).toBeVisible();
    expect(screen.getByRole("tab", { name: "Orquestração" }).elements()).toHaveLength(0);
  });

  it("shows the tab for a tarefa with an orchestrator and opens it by route", async () => {
    mocks.orchestrators.current = [{ id: "a1", title: "Agente um" }];
    await using screen = await render(ui({ threadId: "a1" }));
    await screen.getByRole("tab", { name: "Orquestração" }).click();
    expect(window.location.hash).toBe("#/p/env/p/orquestracao/a1");
    await screen.rerender(ui({ threadId: "a1", tab: "orquestracao" }));
    await expect.element(screen.getByText("Orquestração de a1")).toBeVisible();
  });

  it("shows a temporary chip for an open sub-agent conversation", async () => {
    mocks.subagentTitle.current = "Tabela de vendas";
    mocks.threads.current = { child: thread() };
    await using screen = await render(ui({ threadId: "child" }));
    await expect.element(screen.getByText("Sub-agente: Tabela de vendas")).toBeVisible();
  });

  it("shows no sub-agent chip for a listed agent", async () => {
    mocks.subagentTitle.current = "Tabela de vendas";
    await using screen = await render(ui({ threadId: "a1" }));
    expect(screen.getByText("Sub-agente: Tabela de vendas").elements()).toHaveLength(0);
  });
});

describe("Tarefa", () => {
  it("selects the most recently active agent when the route has none", async () => {
    await using _screen = await render(ui());
    await vi.waitFor(() => expect(window.location.hash).toBe("#/p/env/p/conversa/a1"));
  });

  it("switches agent by route when a chip is clicked", async () => {
    await using screen = await render(ui({ threadId: "a1" }));
    await screen.getByRole("button", { name: /Agente dois/ }).click();
    expect(window.location.hash).toBe("#/p/env/p/conversa/a2");
    await screen.rerender(ui({ threadId: "a2" }));
    await expect.element(screen.getByText("resposta do segundo")).toBeVisible();
  });

  it("lists agents past the cap in a popover with their status", async () => {
    setProject(Array.from({ length: 10 }, (_, i) => agent(`b${i}`, `Bravo ${i}`, "waiting")));
    mocks.threads.current = { b0: thread() };
    await using screen = await render(ui({ threadId: "b0" }));
    expect(screen.getByRole("button", { name: /Bravo/ }).elements()).toHaveLength(8);
    await screen.getByRole("button", { name: "+2" }).click();
    await expect.element(screen.getByRole("menuitem", { name: /Bravo 9/ })).toBeVisible();
    expect(screen.getByRole("menuitem", { name: /Bravo 9/ }).element().textContent).toContain(
      "Aguardando você",
    );
  });

  it("shows an empty state with Nova conversa when no agent is in progress", async () => {
    setProject([]);
    await using screen = await render(<Harness threadId="" />);
    await expect.element(screen.getByText("Nenhum agente em andamento")).toBeVisible();
    await screen.getByRole("button", { name: "Nova conversa" }).last().click();
    await expect.element(screen.getByText("Nova conversa em Proj")).toBeVisible();
  });

  it("opens the new conversation from the + chip", async () => {
    await using screen = await render(<Harness threadId="a1" />);
    await screen.getByRole("button", { name: "Nova conversa" }).click();
    await expect.element(screen.getByText("Nova conversa em Proj")).toBeVisible();
  });

  it("leaves the new conversation form when the route moves to another agent", async () => {
    await using screen = await render(<Harness threadId="a1" />);
    await screen.getByRole("button", { name: "Nova conversa" }).click();
    await expect.element(screen.getByText("Nova conversa em Proj")).toBeVisible();
    await screen.rerender(<Harness threadId="a2" />);
    await expect.element(screen.getByText("resposta do segundo")).toBeVisible();
    expect(screen.getByText("Nova conversa em Proj").elements()).toHaveLength(0);
  });

  it("collapses the tool rows of one turn into a summary that expands on click", async () => {
    mocks.threads.current = {
      a1: thread({
        rows: [
          assistant("m1", "vou rodar"),
          command("c1", "ls -la", "arquivos"),
          command("c2", "pwd", "/tmp"),
          assistant("m2", "pronto"),
        ],
      }),
    };
    await using screen = await render(ui({ threadId: "a1" }));
    const summary = screen.getByRole("button", { name: /Trabalhou por .* · 2 ferramentas/ });
    await expect.element(summary).toBeVisible();
    expect(screen.getByText("ls -la").elements()).toHaveLength(0);
    await summary.click();
    await expect.element(screen.getByText("ls -la")).toBeVisible();
    await expect.element(screen.getByText("Claude").first()).toBeVisible();
  });

  it("highlights a fenced code block and shows Copiado after copying", async () => {
    mocks.threads.current = {
      a1: thread({ rows: [assistant("m", "```ts\nconst x = 1;\n```")] }),
    };
    const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    await using screen = await render(ui({ threadId: "a1" }));
    expect(screen.container.querySelector("pre [style*='--sh-']")).not.toBeNull();
    await screen.getByRole("button", { name: "Copiar código" }).click();
    expect(writeText).toHaveBeenCalledWith("const x = 1;\n");
    await expect.element(screen.getByText("Copiado")).toBeVisible();
  });

  it("shows Nenhum plano ainda and the todo steps of an agent that has them", async () => {
    mocks.plans.current = {
      a1: { proposedPlan: null, steps: [], progress: null },
      a2: {
        proposedPlan: { id: "pl", markdown: "## Fazer\n\ncoisas", status: "proposed" },
        steps: [
          { id: "s1", text: "Passo feito", status: "completed" },
          { id: "s2", text: "Passo atual", status: "running" },
        ],
        progress: { completed: 1, total: 2, current: "Passo atual" },
      },
    };
    {
      await using screen = await render(ui({ threadId: "a1", tab: "plano" }));
      await expect.element(screen.getByText("Nenhum plano ainda")).toBeVisible();
      expect(screen.getByRole("heading", { name: "Fazer" }).elements()).toHaveLength(0);
    }
    await using screen = await render(ui({ threadId: "a2", tab: "plano" }));
    await expect.element(screen.getByRole("heading", { name: "Fazer" })).toBeVisible();
    await expect.element(screen.getByText("Passo feito")).toBeVisible();
    await expect.element(screen.getByText("Passo atual")).toBeVisible();
  });

  it("keeps the MVP flows: send, interrupt and approve inline", async () => {
    mocks.threads.current = {
      a1: thread({
        summary: { ...thread().summary!, running: true, status: "working" },
        pending: {
          approvals: [
            {
              requestId: "req" as never,
              requestKind: "command",
              createdAt: "2026-12-09T10:00:00.000Z",
              detail: "rm -rf build",
              responseCapability: "live",
            },
          ],
          userInputs: [],
        },
      }),
    };
    await using screen = await render(ui({ threadId: "a1" }));
    await screen.getByRole("button", { name: "Aprovar", exact: true }).click();
    expect(mocks.respondToApproval).toHaveBeenCalled();
    await screen.getByRole("button", { name: "Interromper" }).click();
    expect(mocks.interruptThread).toHaveBeenCalled();
  });

  it("sends a message from the composer", async () => {
    await using screen = await render(ui({ threadId: "a1" }));
    await screen.getByRole("textbox").fill("oi");
    await screen.getByRole("button", { name: /Enviar/ }).click();
    expect(mocks.sendMessage).toHaveBeenCalledWith({ environmentId: env, threadId: "a1" }, "oi");
  });

  it("mounts Revisão for the selected agent", async () => {
    await using screen = await render(ui({ threadId: "a1", tab: "revisao" }));
    await expect.element(screen.getByText("Revisão de a1")).toBeVisible();
  });
});
