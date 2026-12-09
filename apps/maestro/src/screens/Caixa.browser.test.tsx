import { EnvironmentId, ProjectId, RuntimeRequestId, ThreadId } from "@t3tools/contracts";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { render } from "../../test/render";
import type { InboxEntry } from "~/state/inbox";

const mocks = vi.hoisted(() => ({
  entries: [] as ReadonlyArray<unknown>,
  respondToApproval: vi.fn(),
  respondToUserInput: vi.fn(),
  navigate: vi.fn(),
}));
vi.mock("~/state/inbox", () => ({ useInbox: () => mocks.entries }));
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
const approvalEntry = (id: string, thread: string, detail: string): InboxEntry => ({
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

it("links an open entry to the conversa", async () => {
  mocks.entries = [{ ...approvalEntry("open", "t1", ""), request: { kind: "open" } }];
  await using screen = await render(<Caixa selected={null} />);
  await expect.element(screen.getByText("Esperando: abra a conversa")).toBeVisible();
  await expect
    .element(screen.getByRole("link", { name: "Abrir a conversa" }))
    .toHaveAttribute("href", "#/p/env/p1/conversa/t1");
});
