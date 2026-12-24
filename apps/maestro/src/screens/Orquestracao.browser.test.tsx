// oxlint-disable t3code/no-mock-soup-in-tests -- This test stubs the live T3 server connection and state hooks, which a browser test cannot run.
import type { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { render } from "../../test/render";
import type { OrchestrationView, OrchNode } from "~/state/orchestration";
import { Orquestracao } from "./Orquestracao";

const env = "env" as EnvironmentId;
const projectId = "p" as ProjectId;

const mocks = vi.hoisted(() => ({
  orchestrators: { current: [] as Array<{ id: string; title: string }> },
  view: { current: null as unknown },
}));

vi.mock("~/state/orchestration", () => ({
  useOrchestrators: () => mocks.orchestrators.current,
  useOrchestration: () => mocks.view.current,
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
  line: "Pronto",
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
  title: "Orquestrador",
  state: "working",
});
const view = (patch: Partial<OrchestrationView> = {}): OrchestrationView => ({
  nodes: [
    orq,
    node("a", { column: 0 }),
    node("w", { column: 1, state: "waiting", opens: "caixa" }),
  ],
  columns: ["Tabela", "Gráfico"],
  events: [{ id: 1, at: Date.parse("2026-12-10T09:30:00Z"), text: "Sub-agente Tabela concluiu" }],
  historyUnavailable: null,
  ...patch,
});

const ui = (orchestratorId: string | null = null) => (
  <Orquestracao
    environmentId={env}
    projectId={projectId}
    orchestratorId={orchestratorId as ThreadId | null}
  />
);

beforeEach(() => {
  window.location.hash = "";
  // The test viewport is narrow, where the view defaults to the timeline.
  window.localStorage.setItem("maestro.orquestracao.view", "grafo");
  mocks.orchestrators.current = [{ id: "orq", title: "Orquestrador" }];
  mocks.view.current = view();
});

describe("Orquestracao", () => {
  it("shows each node's state, model and duration, and the event list", async () => {
    await using screen = await render(ui());
    const card = screen.getByRole("button", { name: /Parte a, Pronto, feito/ });
    await expect.element(card).toBeVisible();
    expect(card.element().textContent).toContain("sonnet");
    expect(card.element().textContent).toContain("12 min");
    await expect.element(screen.getByText("Sub-agente Tabela concluiu")).toBeVisible();
  });

  it("opens a done node's conversation", async () => {
    await using screen = await render(ui());
    await screen.getByRole("button", { name: /Parte a,/ }).click();
    expect(window.location.hash).toBe("#/p/env/p/conversa/a");
  });

  it("opens a waiting node's request in the Caixa", async () => {
    await using screen = await render(ui());
    await screen.getByRole("button", { name: /Parte w,/ }).click();
    expect(window.location.hash).toBe("#/caixa/env/w");
  });

  it("reaches a node with Tab and opens it with Enter", async () => {
    await using screen = await render(ui());
    const canvas = screen.getByRole("application");
    (canvas.element() as HTMLElement).focus();
    for (
      let i = 0;
      i < 4 && !document.activeElement?.getAttribute("aria-label")?.startsWith("Parte a,");
      i++
    ) {
      await userEvent.tab();
    }
    expect(document.activeElement?.getAttribute("aria-label")).toMatch(/^Parte a,/);
    await userEvent.keyboard("{Enter}");
    expect(window.location.hash).toBe("#/p/env/p/conversa/a");
  });

  it("shows the empty line for an orchestrator that delegated nothing", async () => {
    mocks.view.current = view({ nodes: [orq], columns: [] });
    await using screen = await render(ui());
    await expect
      .element(screen.getByText("O orquestrador ainda não delegou nenhuma parte."))
      .toBeVisible();
  });

  it("says Histórico indisponível while the supervisor is down, and still draws the tree", async () => {
    mocks.view.current = view({ events: [], historyUnavailable: "Sem conexão com o supervisor" });
    await using screen = await render(ui());
    await expect.element(screen.getByText(/Histórico indisponível/)).toBeVisible();
    await expect.element(screen.getByRole("button", { name: /Parte a,/ })).toBeVisible();
  });

  it("renders a native group as a row that is not a button", async () => {
    mocks.view.current = view({
      nodes: [
        orq,
        node("a"),
        node("native:a", {
          threadId: null,
          depth: 2,
          parentId: "a",
          kind: "native-group",
          title: "3 sub-agentes nativos",
          opens: null,
        }),
      ],
      columns: ["Tabela"],
    });
    await using screen = await render(ui());
    await expect
      .element(screen.getByRole("group", { name: /3 sub-agentes nativos/ }))
      .toBeVisible();
  });

  it("explains an empty tab when the project has no orchestrator", async () => {
    mocks.orchestrators.current = [];
    await using screen = await render(ui());
    await expect.element(screen.getByText("Este projeto não tem orquestrador.")).toBeVisible();
  });

  it("picks among several orchestrators with chips", async () => {
    mocks.orchestrators.current = [
      { id: "orq", title: "Orquestrador" },
      { id: "orq2", title: "Segundo orquestrador" },
    ];
    await using screen = await render(ui());
    await expect
      .element(screen.getByRole("button", { name: "Orquestrador", exact: true }))
      .toHaveAttribute("aria-pressed", "true");
    await screen.getByRole("button", { name: "Segundo orquestrador" }).click();
    expect(window.location.hash).toBe("#/p/env/p/orquestracao/orq2");
  });

  it("zooms with a two-finger pinch and pans with a one-finger drag", async () => {
    await using screen = await render(ui());
    const canvas = screen.getByRole("application").element() as HTMLElement;
    // Synthetic pointers are not "active" for the browser, so capture would throw.
    canvas.setPointerCapture = () => {};
    const canvasBox = canvas.getBoundingClientRect();
    const pointer = (type: string, id: number, x: number, y: number) =>
      canvas.dispatchEvent(
        new PointerEvent(type, {
          pointerId: id,
          pointerType: "touch",
          clientX: canvasBox.left + x,
          clientY: canvasBox.top + y,
          bubbles: true,
        }),
      );
    const layer = () => screen.getByTestId("graph-canvas").element() as HTMLElement;
    const zoomText = () => screen.getByText(/^\d+%$/).element().textContent;
    const before = Number.parseInt(zoomText() ?? "0");
    const origin = layer().style.transform;

    pointer("pointerdown", 1, 200, 200);
    pointer("pointermove", 1, 230, 215);
    pointer("pointerup", 1, 230, 215);
    await vi.waitFor(() => expect(layer().style.transform).not.toBe(origin));

    pointer("pointerdown", 1, 200, 200);
    pointer("pointerdown", 2, 260, 200);
    pointer("pointermove", 2, 380, 200);
    await vi.waitFor(() => expect(Number.parseInt(zoomText() ?? "0")).toBeGreaterThan(before));
    pointer("pointerup", 1, 200, 200);
    pointer("pointerup", 2, 380, 200);
  });

  it("switches to the timeline, remembers the choice and counts parallel agents", async () => {
    window.localStorage.removeItem("maestro.orquestracao.view");
    mocks.view.current = view({
      nodes: [
        orq,
        node("a", { state: "working" }),
        node("w", { state: "waiting", opens: "caixa" }),
      ],
    });
    await using screen = await render(ui());
    await expect.element(screen.getByText(/1\s+agente em paralelo/)).toBeVisible();
    await screen.getByRole("button", { name: "Linha do tempo" }).click();
    await expect.element(screen.getByRole("list", { name: "Linha do tempo" })).toBeVisible();
    expect(window.localStorage.getItem("maestro.orquestracao.view")).toBe("linha");
    await screen.getByRole("button", { name: "Parte w" }).click();
    expect(window.location.hash).toBe("#/caixa/env/w");
    window.localStorage.removeItem("maestro.orquestracao.view");
  });
});
