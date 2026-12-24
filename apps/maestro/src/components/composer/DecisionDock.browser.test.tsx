import { EnvironmentId, RuntimeRequestId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import { draftKey, useComposerDraft } from "~/state/composerDraft";
import type { PendingThreadRequests } from "~/state/thread";
import { DecisionDock } from "./DecisionDock";

const generateReplyDraft = vi.hoisted(() => vi.fn());
// oxlint-disable-next-line t3code/no-mock-soup-in-tests -- the real call needs a live environment RPC
vi.mock("~/state/fork", () => ({ generateReplyDraft }));

const threadRef = {
  environmentId: EnvironmentId.make("env-draft"),
  threadId: ThreadId.make("thread-draft"),
};
function DraftProbe() {
  return <output aria-label="rascunho">{useComposerDraft(draftKey(threadRef)).text}</output>;
}
const respondToApproval = vi.fn();
const respondToUserInput = vi.fn();
const dock = (value: PendingThreadRequests) => (
  <DecisionDock pending={value} onApprove={respondToApproval} onAnswer={respondToUserInput} />
);

const pending: PendingThreadRequests = {
  userInputs: [
    {
      requestId: RuntimeRequestId.make("q1"),
      createdAt: "2026-12-09T10:00:00.000Z",
      questions: [
        {
          id: "cache",
          header: "Cache",
          question: "Qual estratégia de cache?",
          multiSelect: false,
          options: [
            { label: "Invalidar por chave", description: "Só a lista afetada" },
            { label: "Sem cache", description: "Sempre busca" },
          ],
        },
      ],
      responseCapability: "live",
      dismissible: false,
    },
  ],
  approvals: [
    {
      requestId: RuntimeRequestId.make("a1"),
      requestKind: "command",
      createdAt: "2026-12-09T10:05:00.000Z",
      detail: "rm -rf dist",
      responseCapability: "live",
    },
  ],
};

beforeEach(() => {
  respondToApproval.mockReset();
  respondToUserInput.mockReset();
  respondToUserInput.mockResolvedValue({ ok: true, value: undefined });
});

it("shows the first request in full, counts the others and answers with the digit keys", async () => {
  await using screen = await render(dock(pending));

  await expect.element(screen.getByText("Qual estratégia de cache?")).toBeVisible();
  await expect.element(screen.getByText("1 de 2")).toBeVisible();
  expect(screen.getByText("rm -rf dist").elements()).toHaveLength(0);

  await userEvent.keyboard("1");
  await expect
    .element(screen.getByRole("button", { name: /Invalidar por chave/ }))
    .toHaveAttribute("aria-pressed", "true");
  await userEvent.keyboard("{Enter}");
  await vi.waitFor(() =>
    expect(respondToUserInput).toHaveBeenCalledWith("q1", {
      cache: "Invalidar por chave",
    }),
  );
});

it("moves between requests with the arrows", async () => {
  await using screen = await render(dock(pending));
  await screen.getByRole("button", { name: "Próxima" }).click();
  await expect.element(screen.getByText("rm -rf dist")).toBeVisible();
  await expect.element(screen.getByText("2 de 2")).toBeVisible();
  expect(screen.getByText("Qual estratégia de cache?").elements()).toHaveLength(0);
});

it("answers an approval with its digit key", async () => {
  respondToApproval.mockResolvedValue({ ok: true, value: undefined });
  await using screen = await render(dock(pending));
  await screen.getByRole("button", { name: "Próxima" }).click();
  await userEvent.keyboard("3");
  await vi.waitFor(() => expect(respondToApproval).toHaveBeenCalledWith("a1", "accept"));
});

it("folds on Depois without calling the server, and opens again on request", async () => {
  await using screen = await render(dock(pending));
  await screen.getByRole("button", { name: "Depois" }).click();
  expect(screen.getByText("Qual estratégia de cache?").elements()).toHaveLength(0);
  await expect.element(screen.getByText("2 pendentes")).toBeVisible();
  expect(respondToUserInput).not.toHaveBeenCalled();
  expect(respondToApproval).not.toHaveBeenCalled();

  await screen.getByRole("button", { name: /Mostrar/ }).click();
  await expect.element(screen.getByText("Qual estratégia de cache?")).toBeVisible();
});

it("opens again when a new request arrives after Depois", async () => {
  await using screen = await render(dock(pending));
  await screen.getByRole("button", { name: "Depois" }).click();
  await screen.rerender(
    dock({
      ...pending,
      approvals: [
        ...pending.approvals,
        { ...pending.approvals[0]!, requestId: RuntimeRequestId.make("a2") },
      ],
    }),
  );
  await expect.element(screen.getByText("1 de 3")).toBeVisible();
});

it("ignores held-down digits and leaves Enter to a focused button", async () => {
  await using screen = await render(dock(pending));
  await userEvent.keyboard("1");
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "2", repeat: true }));
  await expect
    .element(screen.getByRole("button", { name: /Invalidar por chave/ }))
    .toHaveAttribute("aria-pressed", "true");
  await expect
    .element(screen.getByRole("button", { name: /Sem cache/ }))
    .toHaveAttribute("aria-pressed", "false");

  screen
    .getByRole("button", { name: /Sem cache/ })
    .element()
    .focus();
  await userEvent.keyboard("{Enter}");
  expect(respondToUserInput).not.toHaveBeenCalled();
});

it("drafts a reply into the composer without sending it", async () => {
  let finish: (value: unknown) => void = () => {};
  generateReplyDraft.mockReturnValue(new Promise((resolve) => (finish = resolve)));
  await using screen = await render(
    <>
      <DecisionDock
        pending={pending}
        threadRef={threadRef}
        onApprove={respondToApproval}
        onAnswer={respondToUserInput}
      />
      <DraftProbe />
    </>,
  );

  await screen.getByRole("button", { name: /Rascunhar resposta/ }).click();
  await expect
    .element(screen.getByRole("button", { name: /Rascunhando/ }))
    .toHaveAttribute("aria-busy", "true");
  expect(generateReplyDraft).toHaveBeenCalledWith(threadRef.environmentId, {
    threadId: threadRef.threadId,
  });

  finish({ ok: true, value: { text: "Invalidar por chave." } });
  await expect.element(screen.getByLabelText("rascunho")).toHaveTextContent("Invalidar por chave.");
  expect(respondToUserInput).not.toHaveBeenCalled();
  expect(respondToApproval).not.toHaveBeenCalled();
});

it("shows a draft error inline and registers R as the shortcut", async () => {
  generateReplyDraft.mockResolvedValue({ ok: false, error: "Sem pedido pendente." });
  await using screen = await render(
    <DecisionDock
      pending={pending}
      threadRef={threadRef}
      onApprove={respondToApproval}
      onAnswer={respondToUserInput}
    />,
  );
  await userEvent.keyboard("r");
  await expect.element(screen.getByRole("alert")).toHaveTextContent("Sem pedido pendente.");
});

it("offers no reply draft for an approval", async () => {
  await using screen = await render(
    <DecisionDock
      pending={{ userInputs: [], approvals: pending.approvals }}
      threadRef={threadRef}
      onApprove={respondToApproval}
      onAnswer={respondToUserInput}
    />,
  );
  await expect
    .element(screen.getByRole("button", { name: /Rascunhar resposta/ }))
    .not.toBeInTheDocument();
});
