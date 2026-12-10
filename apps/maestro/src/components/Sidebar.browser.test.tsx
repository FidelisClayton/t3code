import type { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts";
import { describe, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { render } from "../../test/render";
import type { ProjectView } from "~/state/projects";
import { Sidebar } from "./Sidebar";

const environmentId = "env" as EnvironmentId;

function view(id: string, title: string, agentTitles: string[]): ProjectView {
  return {
    project: { environmentId, id: id as ProjectId, title, workspaceRoot: `/w/${id}` },
    status: "working",
    agents: agentTitles.map((agentTitle, i) => ({
      environmentId,
      id: `${id}-a${i}` as ThreadId,
      projectId: id as ProjectId,
      title: agentTitle,
      status: "working",
      now: "",
      nowSource: "computed" as const,
      nowAt: null,
      lastRunAt: null,
      latestActivityAt: "2026-12-09T10:00:00.000Z",
      model: "m",
      planProgress: null,
    })),
    segments: { shown: agentTitles.map(() => "working" as const), more: 0 },
    line: null,
  };
}

const projects = [
  view("p1", "Relatórios", ["Corrigir filtro"]),
  view("p2", "Cobrança", ["Exportar"]),
];

function ui(over: Partial<Parameters<typeof Sidebar>[0]> = {}) {
  return (
    <Sidebar
      ready
      projects={projects}
      route={{ name: "home" }}
      inboxCount={0}
      onNewThread={vi.fn()}
      {...over}
    />
  );
}

describe("Sidebar", () => {
  it("narrows the tarefa list by tarefa or agent title", async () => {
    await using screen = await render(ui());
    await expect.element(screen.getByText("Cobrança")).toBeVisible();
    await userEvent.type(screen.getByLabelText("Buscar tarefas"), "relat");
    await expect.element(screen.getByText("Cobrança")).not.toBeInTheDocument();
    await expect.element(screen.getByText("Relatórios")).toBeVisible();
    await userEvent.clear(screen.getByLabelText("Buscar tarefas"));
    await userEvent.type(screen.getByLabelText("Buscar tarefas"), "exportar");
    await expect.element(screen.getByText("Relatórios")).not.toBeInTheDocument();
    await expect.element(screen.getByText("Cobrança")).toBeVisible();
  });

  it("shows the inbox count on the Caixa row", async () => {
    await using screen = await render(ui({ inboxCount: 3 }));
    await expect
      .element(screen.getByRole("button", { name: /Caixa de decisões.*3 esperando/ }))
      .toBeVisible();
    await expect.element(screen.getByTestId("inbox-badge")).toBeVisible();
  });

  it("opens the tarefa's conversa route on click", async () => {
    await using screen = await render(ui());
    await userEvent.click(screen.getByRole("button", { name: /^Trabalhando.*Relatórios/ }));
    expect(window.location.hash).toBe("#/p/env/p1/conversa");
  });

  it("lists the open tarefa's agents and opens one", async () => {
    await using screen = await render(
      ui({
        route: {
          name: "project",
          environmentId,
          projectId: "p1" as ProjectId,
          tab: "plano",
          threadId: null,
        },
      }),
    );
    await userEvent.click(screen.getByRole("button", { name: /Corrigir filtro/ }));
    expect(window.location.hash).toBe("#/p/env/p1/plano/p1-a0");
  });

  it("offers Nova conversa per tarefa", async () => {
    const onNewThread = vi.fn();
    await using screen = await render(ui({ onNewThread }));
    await userEvent.click(screen.getByRole("button", { name: "Nova conversa em Cobrança" }));
    expect(onNewThread).toHaveBeenCalledWith({ environmentId, projectId: "p2" });
  });
});
