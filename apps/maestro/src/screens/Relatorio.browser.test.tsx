// oxlint-disable t3code/no-mock-soup-in-tests -- This test stubs the live T3 server connection and state hooks, which a browser test cannot run.
import type { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { render } from "../../test/render";
import type { OrchestrationView, OrchNode } from "~/state/orchestration";
import { Relatorio } from "./Relatorio";

const env = "env" as EnvironmentId;
const projectId = "p" as ProjectId;

const mocks = vi.hoisted(() => ({
  view: { current: null as unknown },
  summaries: { current: {} as Record<string, { text: string }> },
  rows: { current: [] as unknown[] },
}));

vi.mock("~/state/orchestration", () => ({
  useOrchestrators: () => [{ id: "orq", title: "Orquestrador" }],
  useOrchestration: () => mocks.view.current,
}));
vi.mock("~/state/supervisor", () => ({
  useSupervisor: () => ({ summaries: mocks.summaries.current }),
}));
vi.mock("~/state/thread", () => ({ useThread: () => ({ rows: mocks.rows.current }) }));
vi.mock("~/state/cost", () => ({
  useThreadCost: () => null,
  summarizeCost: () => null,
  costLabel: () => "",
}));

const node = (id: string, patch: Partial<OrchNode> = {}): OrchNode => ({
  id,
  threadId: id,
  parentId: "orq",
  depth: 1,
  column: 0,
  kind: "delegated",
  title: `Parte ${id}`,
  state: "done",
  line: `linha ${id}`,
  model: "sonnet",
  startedAt: 0,
  durationMs: 12 * 60_000,
  opens: "conversa",
  ...patch,
});
const orq = node("orq", {
  parentId: null,
  depth: 0,
  column: -1,
  kind: "orchestrator",
  title: "Migrar o painel",
  state: "working",
});
const view = (nodes: OrchNode[]): OrchestrationView => ({
  nodes: [orq, ...nodes],
  columns: [],
  events: [],
  historyUnavailable: null,
});

const ui = () => (
  <Relatorio environmentId={env} projectId={projectId} orchestratorId={null as ThreadId | null} />
);

beforeEach(() => {
  window.location.hash = "";
  mocks.summaries.current = {};
  mocks.rows.current = [];
  mocks.view.current = view([
    node("a"),
    node("b"),
    node("w", { state: "waiting", opens: "caixa", line: "Quer aprovação" }),
  ]);
});

describe("Relatorio", () => {
  it("lists blockers first, counts ready parts and opens a waiting part in the Caixa", async () => {
    await using screen = await render(ui());
    await expect.element(screen.getByText("2 de 3 prontas")).toBeVisible();
    await expect.element(screen.getByRole("region", { name: "Bloqueios" })).toBeVisible();
    await screen
      .getByRole("region", { name: "Bloqueios" })
      .getByRole("button", { name: /Parte w/ })
      .click();
    expect(window.location.hash).toBe("#/caixa/env/w");
  });

  it("prefers the supervisor's part summary over the live line", async () => {
    mocks.summaries.current = { "part:a": { text: "Entregou a tabela." } };
    await using screen = await render(ui());
    await expect.element(screen.getByText("Entregou a tabela.")).toBeVisible();
    expect(screen.getByText("linha a").elements()).toHaveLength(0);
    await expect.element(screen.getByText("linha b")).toBeVisible();
  });

  it("shows the final report from the orchestrator's last message", async () => {
    const json = JSON.stringify({
      resumo: "Painel migrado.",
      feito: ["Tabela"],
      pendente: [],
      links: [],
      arquivos: [],
    });
    mocks.rows.current = [
      {
        item: {
          type: "assistant_message",
          text: `Fim\n\n\`\`\`maestro-relatorio\n${json}\n\`\`\``,
        },
      },
    ];
    await using screen = await render(ui());
    await expect.element(screen.getByText("Relatório final")).toBeVisible();
    await expect.element(screen.getByText("Painel migrado.")).toBeVisible();
  });

  it("shows the empty line when nothing was delegated", async () => {
    mocks.view.current = view([]);
    await using screen = await render(ui());
    await expect
      .element(screen.getByText("O orquestrador ainda não delegou nenhuma parte."))
      .toBeVisible();
  });
});
