import { EnvironmentId, MessageId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/styles.css";
import { render } from "../../../test/render";
import { Markdown, type MarkdownSource } from "../Markdown";

const source = (streaming = false): MarkdownSource => ({
  environmentId: EnvironmentId.make("env"),
  threadId: ThreadId.make("thread"),
  messageId: MessageId.make("msg"),
  streaming,
});

const fence = (language: string, body: unknown) =>
  `\`\`\`${language}\n${JSON.stringify(body)}\n\`\`\``;

const FIXTURES: Array<[string, unknown, string]> = [
  [
    "status",
    { title: "Migração", attention: "optional", state: "done", body: "Tudo certo" },
    "Migração",
  ],
  ["facts", { items: [{ title: "Cache", brief: "Frio", tone: "warn" }] }, "Cache"],
  ["metrics", { items: [{ label: "Testes", value: "345" }] }, "345"],
  ["steps", { items: [{ label: "Rodar testes", owner: "agent", state: "done" }] }, "Rodar testes"],
  [
    "risks",
    { items: [{ title: "Perda de dados", impact: "Alto", evidence: "verified" }] },
    "Perda de dados",
  ],
  [
    "scope",
    { title: "Arquivos", unit: "arquivos", items: [{ label: "web", count: 3 }] },
    "3 arquivos",
  ],
  ["swatches", { items: [{ label: "Primária", role: "botões", hex: "#336699" }] }, "#336699"],
  ["resources", { title: "PRs", coverage: "all", items: [{ title: "Corrige X" }] }, "Corrige X"],
  [
    "recap",
    { lead: "Duas frentes", items: [{ label: "API", status: "running", summary: "em curso" }] },
    "Duas frentes",
  ],
];

describe("custom chat blocks", () => {
  it.each(FIXTURES)("renders a %s block", async (language, body, text) => {
    await using screen = await render(<Markdown text={fence(language, body)} source={source()} />);
    await expect.element(screen.getByText(text).first()).toBeVisible();
    expect(screen.container.querySelector("pre")).toBeNull();
  });

  it("shows a placeholder for an unclosed fence while streaming", async () => {
    await using screen = await render(
      <Markdown text={'```status\n{"title": "Mig'} source={source(true)} />,
    );
    await expect.element(screen.getByText("Preparando componente…")).toBeVisible();
  });

  it("shows the invalid card with the raw source collapsed", async () => {
    await using screen = await render(
      <Markdown text={'```status\n{"title": 1}\n```'} source={source()} />,
    );
    await expect.element(screen.getByText(/Não foi possível mostrar/)).toBeVisible();
    expect(screen.container.querySelector("details")?.open).toBe(false);
  });

  it("renders html render in a sandboxed frame, and plain html as code", async () => {
    await using screen = await render(
      <Markdown
        text={"```html render\n<p>oi</p>\n```\n\n```html\n<b>x</b>\n```"}
        source={source()}
      />,
    );
    await expect
      .element(screen.getByLabelText("Conteúdo HTML"))
      .toHaveAttribute("sandbox", "allow-scripts allow-forms");
    await expect.element(screen.getByText("<b>x</b>")).toBeVisible();
  });

  it("registers reference titles and shows them on ref: links without rendering the fence", async () => {
    const text = `${fence("reference", { id: "doc/r1", title: "Contexto", summary: "Resumo", body: "Corpo" })}\n\nVeja [o plano](ref:doc/r1).`;
    await using screen = await render(<Markdown text={text} source={source()} />);
    await userEvent.hover(screen.getByText("o plano"));
    await expect.element(page.getByText("Resumo")).toBeVisible();
    expect(screen.container.querySelector("pre")).toBeNull();
    expect(page.getByText("Corpo").elements()).toHaveLength(0);
  });
});
