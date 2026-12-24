import { EnvironmentId, MessageId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { deriveMarkdownAnswers } from "@t3tools/shared/markdownBlocks/markdownAnswers";
import { describe, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import "~/styles.css";
import { render } from "../../../test/render";
import { Composer } from "../Composer";
import { Markdown } from "../Markdown";
import { UserText } from "../UserText";
import { sentFormValues } from "./answered";
import { AnswersContext } from "./context";
import { Form } from "./Form";

// Each test owns a thread, so drafts kept in the shared registry never leak between tests.
let counter = 0;
function thread() {
  const id = `t${++counter}`;
  const ref = { environmentId: EnvironmentId.make("env"), threadId: ThreadId.make(id) };
  const messageId = MessageId.make(`m${counter}`);
  return { ref, messageId, source: { ...ref, messageId, streaming: false } };
}

const fence = (language: string, body: unknown) =>
  `\`\`\`${language}\n${JSON.stringify(body)}\n\`\`\``;

const NEXT = fence("next", {
  items: [
    {
      type: "approve",
      ask: "Publicar a versão?",
      actions: [
        { label: "Aprovar", choice: "pick/yes", primary: true },
        { label: "Adiar", choice: "pick/later" },
      ],
    },
  ],
});

async function renderChat(text: string) {
  const { ref, source } = thread();
  const onSubmit = vi.fn(async () => ({ ok: true as const, value: undefined }));
  const screen = await render(
    <>
      <div data-message-id={source.messageId}>
        <Markdown text={text} source={source} />
      </div>
      <Composer threadRef={ref} onSubmit={onSubmit} />
    </>,
  );
  return { screen, onSubmit };
}

describe("answering from chat blocks", () => {
  it("a next action adds a Selected row to the draft and a chip, and sends the row", async () => {
    const { screen, onSubmit } = await renderChat(NEXT);
    await using _ = screen;
    await userEvent.click(screen.getByRole("button", { name: "Aprovar", exact: true }));
    await expect.element(screen.getByText("Selecionado: Aprovar")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Enviar mensagem" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    const [sent] = onSubmit.mock.calls[0] as unknown as [string];
    expect(sent).toMatch(
      /^Selected pick\/yes: \[Assistant quote\]\(t3-citation:\/\/v1\/env\/t\d+\/m\d+\?text=Aprovar&start=\d+&end=\d+&prefix=.*&suffix=.*\)$/,
    );
    expect(decodeURIComponent(sent)).toContain("suffix=Adiar");
    await expect.element(screen.getByRole("list", { name: "Respostas" })).not.toBeInTheDocument();
  });

  it("a single choice replaces the other choice of its group, a multi choice toggles", async () => {
    const { screen } = await renderChat(
      "Escolha [A](choice:g/a) ou [B](choice:g/b). Extras: [X](choices:e/x) [Y](choices:e/y).",
    );
    await using _ = screen;
    const chips = screen.getByRole("list", { name: "Respostas" });
    await userEvent.click(screen.getByRole("button", { name: "A", exact: true }));
    await userEvent.click(screen.getByRole("button", { name: "B", exact: true }));
    await userEvent.click(screen.getByRole("button", { name: "X", exact: true }));
    await userEvent.click(screen.getByRole("button", { name: "Y", exact: true }));
    await expect.element(chips).toHaveTextContent("Selecionado: BSelecionado: XSelecionado: Y");
    await userEvent.click(screen.getByRole("button", { name: "X", exact: true }));
    await expect.element(chips).toHaveTextContent("Selecionado: BSelecionado: Y");
  });

  it("Algo diferente… saves a comment with the choice", async () => {
    const { screen, onSubmit } = await renderChat(NEXT);
    await using _ = screen;
    await userEvent.click(screen.getByRole("button", { name: "Algo diferente…" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Comentário" }), "Só na sexta");
    await userEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await expect.element(screen.getByText(/Selecionado: Algo diferente…/)).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Enviar mensagem" }));
    const [sent] = onSubmit.mock.calls[0] as unknown as [string];
    expect(sent).toMatch(/^Selected pick\/_other: /);
    expect(decodeURIComponent(sent.replaceAll("+", " "))).toContain("comment=Só na sexta");
  });

  it("removing a chip removes its row", async () => {
    const { screen } = await renderChat(NEXT);
    await using _ = screen;
    await userEvent.click(screen.getByRole("button", { name: "Adiar", exact: true }));
    await userEvent.click(screen.getByRole("button", { name: "Remover Adiar" }));
    await expect.element(screen.getByRole("list", { name: "Respostas" })).not.toBeInTheDocument();
    await expect.element(screen.getByRole("button", { name: "Enviar mensagem" })).toBeDisabled();
  });

  it("a compare option with a choice selects like a choice link", async () => {
    const { screen } = await renderChat(
      fence("compare", {
        attributes: [{ id: "cost", label: "Custo" }],
        options: [
          { id: "a", title: "Plano A", values: { cost: "Baixo" }, choice: "plan/a" },
          {
            id: "b",
            title: "Plano B",
            values: { cost: "Alto" },
            choice: "plan/b",
            recommended: "Mais rápido",
          },
        ],
      }),
    );
    await using _ = screen;
    await expect.element(screen.getByText("Recomendado: Mais rápido")).toBeVisible();
    await expect.element(screen.getByRole("list", { name: "Respostas" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Plano B", exact: true }));
    await expect.element(screen.getByText("Selecionado: Plano B")).toBeVisible();
  });

  it("the form sends its title and answers as JSON, after required fields are filled", async () => {
    const onSend = vi.fn(async () => ({ ok: true as const, value: undefined }));
    await using screen = await render(
      <Form
        form={{
          title: "Contato",
          fields: [{ type: "text", name: "nome", label: "Nome", required: true }],
        }}
        onSend={onSend}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Enviar" }));
    await expect.element(screen.getByRole("alert")).toHaveTextContent("Nome é obrigatório.");
    expect(onSend).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText("Nome *"), "Ana");
    await userEvent.click(screen.getByRole("button", { name: "Enviar" }));
    expect(onSend).toHaveBeenCalledWith('Contato\n\n{\n  "nome": "Ana"\n}');
    await expect.element(screen.getByText("Respondido")).toBeVisible();
    expect(screen.getByRole("button", { name: "Respostas enviadas" }).elements()).toHaveLength(0);
  });

  it("a next card reads Respondido once a user message has its Selected row", async () => {
    const { ref, messageId, source } = thread();
    const { screen: chat } = await renderChat(NEXT);
    await using _chat = chat;
    // Build the row the way a click does, then replay it as a sent message.
    await userEvent.click(chat.getByRole("button", { name: "Aprovar", exact: true }));
    await userEvent.click(chat.getByRole("button", { name: "Enviar mensagem" }));
    await expect.element(chat.getByText("Para você")).toBeVisible();

    const row = `Selected pick/yes: [Assistant quote](t3-citation://v1/${ref.environmentId}/${ref.threadId}/${messageId}?text=Aprovar&start=0&end=7&prefix=&suffix=)`;
    const answers = deriveMarkdownAnswers(
      [
        { role: "assistant", id: messageId, text: "" },
        { role: "user", id: MessageId.make("u1"), text: row },
      ],
      ref,
    );
    await using screen = await render(
      <AnswersContext value={answers}>
        <div data-message-id={messageId}>
          <Markdown text={NEXT} source={source} />
        </div>
      </AnswersContext>,
    );
    await expect.element(screen.getByText("Respondido")).toBeVisible();
  });

  it("a choice is pressed and disabled once a later user message selects it", async () => {
    const { ref, messageId, source } = thread();
    const row = `Selected color/red: [Assistant quote](t3-citation://v1/${ref.environmentId}/${ref.threadId}/${messageId}?text=Red&start=0&end=3&prefix=&suffix=)`;
    const answers = deriveMarkdownAnswers(
      [
        { role: "assistant", id: messageId, text: "" },
        { role: "user", id: MessageId.make("u1"), text: row },
      ],
      ref,
    );
    await using screen = await render(
      <AnswersContext value={answers}>
        <div data-message-id={messageId}>
          <Markdown
            text="Cor: [Red](choice:color/red) ou [Blue](choice:color/blue)."
            source={source}
          />
        </div>
      </AnswersContext>,
    );
    const red = screen.getByRole("button", { name: "Red", exact: true });
    await expect.element(red).toHaveAttribute("aria-pressed", "true");
    await expect.element(red).toBeDisabled();
    await expect.element(screen.getByRole("button", { name: "Blue", exact: true })).toBeDisabled();
  });

  it("a form reads Respondido with the sent values once a later message submits it", async () => {
    const form = {
      title: "Contato",
      fields: [{ type: "text" as const, name: "nome", label: "Nome" }],
    };
    const messageId = MessageId.make("m1");
    const sent = sentFormValues(
      [
        { role: "assistant", id: messageId, text: "" },
        { role: "user", id: MessageId.make("u1"), text: 'Contato\n\n{\n  "nome": "Ana"\n}' },
      ],
      messageId,
      form,
    );
    expect(sent).toEqual({ nome: "Ana" });
    expect(
      sentFormValues([{ role: "user", id: MessageId.make("u0"), text: "oi" }], messageId, form),
    ).toBeUndefined();
    await using screen = await render(<Form form={form} sent={sent} onSend={vi.fn()} />);
    await expect.element(screen.getByText("Respondido")).toBeVisible();
    await expect.element(screen.getByLabelText("Nome")).toHaveValue("Ana");
    await expect.element(screen.getByLabelText("Nome")).toBeDisabled();
  });

  it("a queued form reply counts as answered, so a remount cannot send it twice", async () => {
    const form = {
      title: "Contato",
      fields: [{ type: "text" as const, name: "nome", label: "Nome" }],
    };
    const sent = sentFormValues(
      [
        { role: "assistant", id: "m1", text: "" },
        { role: "user", id: "run1", text: 'Contato\n\n{\n  "nome": "Ana"\n}' },
      ],
      "m1",
      form,
    );
    await using screen = await render(<Form form={form} sent={sent} onSend={vi.fn()} />);
    await expect.element(screen.getByText("Respondido")).toBeVisible();
    await expect.element(screen.getByLabelText("Nome")).toHaveValue("Ana");
  });

  it("a sent message shows its citations as quote chips, not links", async () => {
    const text =
      "Selected pick/yes: [Assistant quote](t3-citation://v1/env/t/m?text=Aprovar&start=0&end=7&prefix=&suffix=)";
    await using screen = await render(
      <p>
        <UserText text={text} />
      </p>,
    );
    expect(screen.container.textContent).toBe("Selecionado: Aprovar");
  });
});
