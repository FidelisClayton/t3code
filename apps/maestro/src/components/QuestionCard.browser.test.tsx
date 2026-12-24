import { RuntimeRequestId } from "@t3tools/contracts/baseSchemas";
import { expect, it, vi } from "vite-plus/test";

import { userEvent } from "vite-plus/test/browser";

import { render } from "../../test/render";
import type { ThreadPendingUserInput, ThreadUserInputQuestion } from "~/state/thread";
import { QuestionCard } from "./QuestionCard";

const question = (
  id: string,
  overrides: Partial<ThreadUserInputQuestion> = {},
): ThreadUserInputQuestion => ({
  id,
  header: `Cabeçalho ${id}`,
  question: `Pergunta ${id}?`,
  multiSelect: false,
  options: [
    { label: `${id} A`, description: "primeira" },
    { label: `${id} B`, description: "segunda" },
  ],
  ...overrides,
});

const request = (questions: ThreadUserInputQuestion[]): ThreadPendingUserInput => ({
  requestId: RuntimeRequestId.make("req-q"),
  createdAt: "2026-12-09T10:00:00.000Z",
  questions,
  responseCapability: "live",
  dismissible: false,
});

it("asks one question at a time and submits every answer in one call", async () => {
  const onSubmit = vi.fn(async () => ({ ok: true as const, value: undefined }));
  await using screen = await render(
    <QuestionCard request={request([question("q1"), question("q2")])} onSubmit={onSubmit} />,
  );

  await expect.element(screen.getByText("Pergunta q1?")).toBeVisible();
  await expect.element(screen.getByText("1 de 2")).toBeVisible();
  expect(screen.getByText("Pergunta q2?").elements()).toHaveLength(0);

  await screen.getByRole("button", { name: /q1 B/ }).click();
  await screen.getByRole("button", { name: "Próxima" }).click();

  await expect.element(screen.getByText("Pergunta q2?")).toBeVisible();
  await expect.element(screen.getByText("2 de 2")).toBeVisible();
  await screen.getByRole("button", { name: /q2 A/ }).click();
  await screen.getByRole("button", { name: "Enviar" }).click();

  expect(onSubmit).toHaveBeenCalledTimes(1);
  expect(onSubmit).toHaveBeenCalledWith({ q1: "q1 B", q2: "q2 A" });
});

it("blocks a multi-select below its minimum and accepts typed custom text", async () => {
  const onSubmit = vi.fn(async () => ({ ok: true as const, value: undefined }));
  await using screen = await render(
    <QuestionCard
      request={request([question("m", { multiSelect: true, minSelections: 2, required: true })])}
      onSubmit={onSubmit}
    />,
  );

  await screen.getByRole("checkbox", { name: /m A/ }).click();
  await expect.element(screen.getByRole("button", { name: "Enviar" })).toBeDisabled();
  await screen.getByRole("checkbox", { name: /m B/ }).click();
  await expect.element(screen.getByRole("button", { name: "Enviar" })).toBeEnabled();
  await screen.unmount();

  await using custom = await render(
    <QuestionCard
      request={request([question("c", { allowCustomAnswer: true })])}
      onSubmit={onSubmit}
    />,
  );
  await custom.getByRole("textbox").fill("minha resposta");
  await custom.getByRole("button", { name: "Enviar" }).click();
  expect(onSubmit).toHaveBeenCalledWith({ c: "minha resposta" });
});

it("page variant picks with a digit and submits on Enter for one single-choice question", async () => {
  const onSubmit = vi.fn(async () => ({ ok: true as const, value: undefined }));
  await using _screen = await render(
    <QuestionCard request={request([question("q1")])} onSubmit={onSubmit} variant="page" />,
  );
  await userEvent.keyboard("{Enter}");
  expect(onSubmit).not.toHaveBeenCalled();
  await userEvent.keyboard("2");
  await userEvent.keyboard("{Enter}");
  expect(onSubmit).toHaveBeenCalledWith({ q1: "q1 B" });
});

it("inline variant and multi-question requests ignore digits", async () => {
  const onSubmit = vi.fn();
  await using screen = await render(
    <QuestionCard request={request([question("q1")])} onSubmit={onSubmit} />,
  );
  await userEvent.keyboard("1");
  await expect
    .element(screen.getByRole("button", { name: /q1 A/ }))
    .toHaveAttribute("aria-pressed", "false");
});
