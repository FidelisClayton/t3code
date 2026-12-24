// oxlint-disable t3code/no-mock-soup-in-tests -- This test stubs the live T3 server connection and state hooks, which a browser test cannot run.
import {
  EnvironmentId,
  ProjectId,
  RuntimeRequestId,
  ThreadId,
} from "@t3tools/contracts/baseSchemas";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { render } from "../../test/render";
import type { InboxEntry } from "~/state/inbox";

const mocks = vi.hoisted(() => ({
  entries: [] as ReadonlyArray<unknown>,
  held: new Set<string>(),
  milestones: [] as ReadonlyArray<unknown>,
  respondToApproval: vi.fn(),
  respondToUserInput: vi.fn(),
  navigate: vi.fn(),
}));
vi.mock("~/state/inbox", async (original) => ({
  ...(await original<typeof import("~/state/inbox")>()),
  useInbox: () => mocks.entries,
  useHeldKeys: () => mocks.held,
}));
vi.mock("~/state/milestones", async (original) => ({
  ...(await original<typeof import("~/state/milestones")>()),
  useMilestones: () => mocks.milestones,
  dismissMilestone: (id: string) => {
    mocks.milestones = mocks.milestones.filter((m) => (m as { id: string }).id !== id);
  },
}));
vi.mock("~/state/commands", () => ({
  respondToApproval: mocks.respondToApproval,
  respondToUserInput: mocks.respondToUserInput,
}));
vi.mock("~/router", async (original) => ({
  ...(await original<typeof import("~/router")>()),
  navigate: mocks.navigate,
}));

import { Caixa } from "./Caixa";

const env = EnvironmentId.make("env");
const approvalEntry = (
  id: string,
  thread: string,
  detail: string,
  approval: Record<string, unknown> = {},
): InboxEntry => ({
  key: `env:${thread}:${id}`,
  environmentId: env,
  threadId: ThreadId.make(thread),
  projectId: ProjectId.make("p1"),
  projectTitle: "Tarefa A",
  threadTitle: `Agente ${thread}`,
  model: "m",
  subagent: false,
  request: {
    kind: "approval",
    approval: {
      requestId: RuntimeRequestId.make(id),
      requestKind: "command",
      createdAt: "2026-12-09T10:00:00.000Z",
      detail,
      responseCapability: "live",
      options: [
        { decision: "decline", label: "Recusar" },
        { decision: "accept", label: "Aprovar" },
      ],
      ...approval,
    },
  },
});
const questionEntry = (id: string, questions: number): InboxEntry => ({
  ...approvalEntry(id, "tq", ""),
  key: `env:tq:${id}`,
  request: {
    kind: "input",
    input: {
      requestId: RuntimeRequestId.make(id),
      createdAt: "2026-12-09T10:00:00.000Z",
      responseCapability: "live",
      dismissible: false,
      questions: Array.from({ length: questions }, (_, i) => ({
        id: `q${i}`,
        header: `H${i}`,
        question: `Pergunta ${i}?`,
        multiSelect: false,
        options: [
          { label: `A${i}`, description: "a" },
          { label: `B${i}`, description: "b" },
        ],
      })),
    },
  },
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.respondToApproval.mockResolvedValue({ ok: true, value: undefined });
  mocks.entries = [];
  mocks.held = new Set();
  mocks.milestones = [];
});

it("shows the supervisor's context below the request, and nothing without one", async () => {
  mocks.entries = [
    { ...approvalEntry("r1", "t1", "rm -rf cache"), context: "Limpava o cache antes do build." },
    approvalEntry("r2", "t2", "pwd"),
  ];
  await using screen = await render(<Caixa selected={null} />);
  await expect.element(screen.getByText("Resumo do supervisor")).toBeVisible();
  await expect.element(screen.getByText("Limpava o cache antes do build.")).toBeVisible();
  await userEvent.keyboard("j");
  await expect.element(screen.getByText("Resumo do supervisor")).not.toBeInTheDocument();
});

it("moves with j and wraps at the end", async () => {
  mocks.entries = [approvalEntry("r1", "t1", "ls"), approvalEntry("r2", "t2", "pwd")];
  await using screen = await render(<Caixa selected={null} />);
  const options = () => screen.getByRole("option");

  await expect.element(options().first()).toHaveAttribute("aria-selected", "true");
  await userEvent.keyboard("j");
  await expect.element(options().nth(1)).toHaveAttribute("aria-selected", "true");
  await userEvent.keyboard("j");
  await expect.element(options().first()).toHaveAttribute("aria-selected", "true");
});

it("picks the second option with 2 and sends it on Enter; Enter alone does nothing", async () => {
  mocks.entries = [approvalEntry("r1", "t1", "ls")];
  await using screen = await render(<Caixa selected={null} />);

  await userEvent.keyboard("{Enter}");
  expect(mocks.respondToApproval).not.toHaveBeenCalled();

  await userEvent.keyboard("2");
  await userEvent.keyboard("{Enter}");
  expect(mocks.respondToApproval).toHaveBeenCalledWith(
    { environmentId: env, threadId: "t1" },
    "r1",
    "accept",
  );
  await expect.element(screen.getByRole("region", { name: "Pedido de aprovação" })).toBeVisible();
});

it("keeps the pick and shows the error when the answer fails", async () => {
  mocks.respondToApproval.mockResolvedValue({ ok: false, error: "Servidor fora do ar" });
  mocks.entries = [approvalEntry("r1", "t1", "ls")];
  await using screen = await render(<Caixa selected={null} />);

  await userEvent.keyboard("1");
  await userEvent.keyboard("{Enter}");

  await expect.element(screen.getByText("Servidor fora do ar")).toBeVisible();
  await expect
    .element(screen.getByRole("button", { name: /Recusar/ }))
    .toHaveAttribute("aria-pressed", "true");
});

it("ignores digits on a multi-question request and shows the stepper", async () => {
  mocks.entries = [questionEntry("rq", 2)];
  await using screen = await render(<Caixa selected={null} />);

  await expect.element(screen.getByText("1 de 2")).toBeVisible();
  await userEvent.keyboard("1");
  await expect
    .element(screen.getByRole("button", { name: /A0/ }))
    .toHaveAttribute("aria-pressed", "false");
});

it("selects the next request and says so when the selected one disappears", async () => {
  mocks.entries = [approvalEntry("r1", "t1", "ls"), approvalEntry("r2", "t2", "pwd")];
  await using screen = await render(<Caixa selected={null} />);

  mocks.entries = [approvalEntry("r2", "t2", "pwd")];
  await screen.rerender(<Caixa selected={null} />);

  await expect.element(screen.getByText("Respondido em outro lugar")).toBeVisible();
  await expect.element(screen.getByRole("option").first()).toHaveAttribute("aria-selected", "true");
  expect(mocks.navigate).toHaveBeenCalledWith(
    { name: "caixa", ref: { environmentId: env, threadId: "t2" } },
    { replace: true },
  );
});

it('does not say "elsewhere" when the request left because it was answered here', async () => {
  mocks.respondToApproval.mockResolvedValue({ ok: true });
  mocks.entries = [approvalEntry("r1", "t1", "ls"), approvalEntry("r2", "t2", "pwd")];
  await using screen = await render(<Caixa selected={null} />);

  await userEvent.keyboard("1");
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => mocks.respondToApproval.mock.calls.length).toBeGreaterThan(0);
  mocks.entries = [approvalEntry("r2", "t2", "pwd")];
  await screen.rerender(<Caixa selected={null} />);

  await expect.element(screen.getByRole("option").first()).toHaveAttribute("aria-selected", "true");
  await expect.element(screen.getByText("Respondido em outro lugar")).not.toBeInTheDocument();
});

it("keeps the thread selected, silently, when its open placeholder becomes the real request", async () => {
  mocks.entries = [
    { ...approvalEntry("open", "t1", ""), request: { kind: "open" } },
    approvalEntry("r2", "t2", "pwd"),
  ];
  await using screen = await render(<Caixa selected={null} />);

  mocks.entries = [approvalEntry("r1", "t1", "ls"), approvalEntry("r2", "t2", "pwd")];
  await screen.rerender(<Caixa selected={null} />);

  await expect.element(screen.getByRole("option").first()).toHaveAttribute("aria-selected", "true");
  await expect.element(screen.getByText("Respondido em outro lugar")).not.toBeInTheDocument();
  expect(mocks.navigate).not.toHaveBeenCalled();
});

it('says "elsewhere" when the selected request leaves but its thread has another request', async () => {
  mocks.entries = [
    approvalEntry("r1", "t1", "ls"),
    approvalEntry("r3", "t1", "cat"),
    approvalEntry("r2", "t2", "pwd"),
  ];
  await using screen = await render(<Caixa selected={null} />);

  mocks.entries = [approvalEntry("r3", "t1", "cat"), approvalEntry("r2", "t2", "pwd")];
  await screen.rerender(<Caixa selected={null} />);

  await expect.element(screen.getByText("Respondido em outro lugar")).toBeVisible();
});

it('says "elsewhere" when an answer failed and the request then left the inbox', async () => {
  mocks.respondToApproval.mockResolvedValue({ ok: false, error: "Servidor fora do ar" });
  mocks.entries = [approvalEntry("r1", "t1", "ls"), approvalEntry("r2", "t2", "pwd")];
  await using screen = await render(<Caixa selected={null} />);

  await userEvent.keyboard("1");
  await userEvent.keyboard("{Enter}");
  await expect.element(screen.getByText("Servidor fora do ar")).toBeVisible();
  mocks.entries = [approvalEntry("r2", "t2", "pwd")];
  await screen.rerender(<Caixa selected={null} />);

  await expect.element(screen.getByText("Respondido em outro lugar")).toBeVisible();
});

it("selects the routed agent's request", async () => {
  mocks.entries = [approvalEntry("r1", "t1", "ls"), approvalEntry("r2", "t2", "pwd")];
  await using screen = await render(
    <Caixa selected={{ environmentId: env, threadId: ThreadId.make("t2") }} />,
  );
  await expect.element(screen.getByRole("option").nth(1)).toHaveAttribute("aria-selected", "true");
});

it("shows the empty state", async () => {
  await using screen = await render(<Caixa selected={null} />);
  await expect.element(screen.getByText("Nada esperando por você")).toBeVisible();
});

it("shows a milestone with its actions and hides it on Dispensar", async () => {
  vi.useFakeTimers({ now: Date.parse("2026-12-09T10:00:00.000Z"), toFake: ["Date"] });
  mocks.milestones = [
    {
      id: "parte-pronta:t1:r1",
      kind: "parte-pronta",
      environmentId: env,
      projectId: ProjectId.make("p1"),
      orchestratorId: ThreadId.make("orq"),
      orchestratorTitle: "Orquestrador",
      threadId: ThreadId.make("t1"),
      partTitle: "Parte 1",
      text: "Migrou o schema.",
      at: Date.parse("2026-12-09T10:00:00.000Z") - 3 * 60_000,
    },
  ];
  await using screen = await render(<Caixa selected={null} />);
  await expect.element(screen.getByText("Migrou o schema.")).toBeVisible();
  await expect.element(screen.getByText("há 3 min")).toBeVisible();
  await expect
    .element(screen.getByRole("link", { name: "Abrir relatório" }))
    .toHaveAttribute("href", "#/p/env/p1/relatorio/orq");
  await expect
    .element(screen.getByRole("link", { name: "Abrir conversa" }))
    .toHaveAttribute("href", "#/p/env/p1/conversa/t1");
  await screen.getByRole("button", { name: "Dispensar" }).click();
  await screen.rerender(<Caixa selected={null} />);
  await expect.element(screen.getByText("Migrou o schema.")).not.toBeInTheDocument();
  vi.useRealTimers();
});

it("links an open entry to the conversa", async () => {
  mocks.entries = [{ ...approvalEntry("open", "t1", ""), request: { kind: "open" } }];
  await using screen = await render(<Caixa selected={null} />);
  await expect.element(screen.getByText("Esperando: abra a conversa")).toBeVisible();
  await expect
    .element(screen.getByRole("link", { name: "Abrir a conversa" }))
    .toHaveAttribute("href", "#/p/env/p1/conversa/t1");
});

describe("group card", () => {
  const same = (id: string, thread: string, approval: Record<string, unknown> = {}) =>
    approvalEntry(id, thread, "rm -rf dist", {
      options: [
        { decision: "decline", label: "Recusar" },
        { decision: "acceptForSession", label: "Aprovar nesta sessão" },
        { decision: "accept", label: "Aprovar" },
      ],
      ...approval,
    });
  const members = (screen: Awaited<ReturnType<typeof render>>) =>
    screen.getByRole("list", { name: "Tarefas do grupo" });

  it("shows two identical approvals as one card that offers only Aprovar and Recusar", async () => {
    mocks.entries = [same("r1", "t1"), same("r2", "t2"), approvalEntry("r3", "t3", "ls")];
    await using screen = await render(<Caixa selected={null} />);

    await expect.element(screen.getByRole("option")).toHaveLength(2);
    await expect.element(members(screen).getByText("Agente t1")).toBeVisible();
    await expect.element(members(screen).getByText("Agente t2")).toBeVisible();
    await expect.element(screen.getByRole("button", { name: /Recusar/ })).toBeVisible();
    await expect.element(screen.getByRole("button", { name: /Aprovar$/ })).toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: /Aprovar nesta sessão/ }))
      .not.toBeInTheDocument();
  });

  it("sends the digit's decision once per member on Enter", async () => {
    mocks.entries = [same("r1", "t1"), same("r2", "t2")];
    await using _screen = await render(<Caixa selected={null} />);

    await userEvent.keyboard("2");
    await userEvent.keyboard("{Enter}");

    await expect.poll(() => mocks.respondToApproval.mock.calls.length).toBe(2);
    expect(mocks.respondToApproval).toHaveBeenCalledWith(
      { environmentId: env, threadId: "t1" },
      "r1",
      "accept",
    );
    expect(mocks.respondToApproval).toHaveBeenCalledWith(
      { environmentId: env, threadId: "t2" },
      "r2",
      "accept",
    );
  });

  it("counts a failed send as done when the request is no longer pending", async () => {
    let fail!: (result: unknown) => void;
    mocks.respondToApproval
      .mockResolvedValueOnce({ ok: true, value: undefined })
      .mockReturnValueOnce(new Promise((resolve) => (fail = resolve)));
    mocks.entries = [same("r1", "t1"), same("r2", "t2")];
    await using screen = await render(<Caixa selected={null} />);

    await userEvent.keyboard("2");
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => mocks.respondToApproval.mock.calls.length).toBe(2);
    // The second request left the inbox before its send reported the failure.
    mocks.entries = [same("r1", "t1")];
    await screen.rerender(<Caixa selected={null} />);
    fail({ ok: false, error: "Já respondido" });

    // r2 does not come back as a card, and its failure is not shown as an error.
    await expect.element(screen.getByRole("option")).toHaveLength(1);
    await expect.element(screen.getByText("Já respondido")).not.toBeInTheDocument();
  });

  it("returns a failed member that is still pending as its own card", async () => {
    mocks.respondToApproval
      .mockResolvedValueOnce({ ok: true, value: undefined })
      .mockResolvedValueOnce({ ok: false, error: "Servidor fora do ar" });
    mocks.entries = [same("r1", "t1"), same("r2", "t2")];
    await using screen = await render(<Caixa selected={null} />);

    await userEvent.keyboard("2");
    await userEvent.keyboard("{Enter}");

    await expect.poll(() => screen.getByRole("option").elements().length).toBe(2);
  });

  it("does not send a not_resumable member and links it to the conversa", async () => {
    mocks.entries = [same("r1", "t1"), same("r2", "t2", { responseCapability: "not_resumable" })];
    await using screen = await render(<Caixa selected={null} />);

    await userEvent.keyboard("2");
    await userEvent.keyboard("{Enter}");

    await expect.poll(() => mocks.respondToApproval.mock.calls.length).toBe(1);
    expect(mocks.respondToApproval).toHaveBeenCalledWith(
      { environmentId: env, threadId: "t1" },
      "r1",
      "accept",
    );
    await expect
      .element(members(screen).getByRole("link", { name: "abrir conversa" }))
      .toHaveAttribute("href", "#/p/env/p1/conversa/t2");
    await expect.element(members(screen).getByText("Respondido")).toHaveLength(1);
  });

  it("does not say 'elsewhere' while an answered group's members leave one by one", async () => {
    mocks.respondToApproval.mockResolvedValue({ ok: true, value: undefined });
    mocks.entries = [same("r1", "t1"), same("r2", "t2")];
    await using screen = await render(<Caixa selected={null} />);
    await userEvent.keyboard("2");
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => mocks.respondToApproval.mock.calls.length).toBe(2);

    mocks.entries = [same("r2", "t2")];
    await screen.rerender(<Caixa selected={null} />);
    await expect.element(screen.getByRole("option")).toHaveLength(1);
    mocks.entries = [];
    await screen.rerender(<Caixa selected={null} />);

    await expect.element(screen.getByText("Nada esperando por você")).toBeVisible();
    await expect.element(screen.getByText(/Respondido em outro lugar/)).not.toBeInTheDocument();
  });

  it("answers a third identical request that arrives after confirm only when asked", async () => {
    mocks.entries = [same("r1", "t1"), same("r2", "t2")];
    await using screen = await render(<Caixa selected={null} />);
    await userEvent.keyboard("2");
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => mocks.respondToApproval.mock.calls.length).toBe(2);

    mocks.entries = [same("r1", "t1"), same("r2", "t2"), same("r3", "t3")];
    await screen.rerender(<Caixa selected={null} />);

    await expect.poll(() => screen.getByRole("option").elements().length).toBe(2);
    expect(mocks.respondToApproval).toHaveBeenCalledTimes(2);
  });
});

describe("focus block", () => {
  const holdOne = () => {
    const held = approvalEntry("r2", "t2", "pwd");
    mocks.entries = [approvalEntry("r1", "t1", "ls"), held];
    mocks.held = new Set([held.key]);
  };

  it("keeps held requests out of the list until 'N guardados' opens them", async () => {
    holdOne();
    await using screen = await render(<Caixa selected={null} />);
    await expect.poll(() => screen.getByRole("option").elements().length).toBe(1);

    await userEvent.click(screen.getByRole("button", { name: "1 guardado" }));
    await expect.poll(() => screen.getByRole("option").elements().length).toBe(2);
    await expect
      .poll(() => screen.getByRole("option").nth(1).element().textContent)
      .toContain("guardado");
  });

  it("explains an inbox with only held requests", async () => {
    const held = approvalEntry("r2", "t2", "pwd");
    mocks.entries = [held];
    mocks.held = new Set([held.key]);
    await using screen = await render(<Caixa selected={null} />);
    await expect.element(screen.getByText("Nada esperando por você")).toBeVisible();
    await expect.element(screen.getByRole("button", { name: "1 guardado" })).toBeVisible();
  });

  it("opens the held section on a route that names a held request and selects it", async () => {
    holdOne();
    await using screen = await render(
      <Caixa selected={{ environmentId: env, threadId: ThreadId.make("t2") }} />,
    );
    await expect
      .element(screen.getByRole("button", { name: "1 guardado" }))
      .toHaveAttribute("aria-expanded", "true");
    const option = screen.getByRole("option").nth(1);
    await expect.element(option).toHaveAttribute("aria-selected", "true");
    await expect.poll(() => option.element().textContent).toContain("guardado");
  });

  it("lists the held requests when the block ends", async () => {
    holdOne();
    await using screen = await render(<Caixa selected={null} />);
    await expect.poll(() => screen.getByRole("option").elements().length).toBe(1);

    mocks.held = new Set();
    await screen.rerender(<Caixa selected={null} />);
    await expect.poll(() => screen.getByRole("option").elements().length).toBe(2);
    await expect.element(screen.getByRole("button", { name: /guardado/ })).not.toBeInTheDocument();
  });
});

it("steps through requests with the stepper and filters by project", async () => {
  mocks.entries = [
    approvalEntry("r1", "t1", "ls"),
    approvalEntry("r2", "t2", "pwd"),
    {
      ...approvalEntry("r3", "t3", "whoami"),
      projectId: ProjectId.make("p2"),
      projectTitle: "Tarefa B",
    },
  ];
  await using screen = await render(<Caixa selected={null} />);
  const options = () => screen.getByRole("option");

  await expect.element(screen.getByText("1 / 3")).toBeVisible();
  await screen.getByRole("button", { name: "Próximo" }).click();
  await expect.element(screen.getByText("2 / 3")).toBeVisible();
  await expect.element(options().nth(1)).toHaveAttribute("aria-selected", "true");
  await screen.getByRole("button", { name: "Anterior" }).click();
  await expect.element(screen.getByText("1 / 3")).toBeVisible();

  await screen.getByRole("button", { name: /Tarefa B/ }).click();
  await expect.element(screen.getByText("1 / 1")).toBeVisible();
});
