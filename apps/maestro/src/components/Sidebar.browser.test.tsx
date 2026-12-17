import type { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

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
  beforeEach(async () => {
    localStorage.clear();
    await page.viewport(1280, 720);
  });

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

  it("lists only agents matching a status filter, under every tarefa", async () => {
    const base = view("p1", "Relatórios", ["Corrigir filtro", "Revisar"]);
    const mixed = {
      ...base,
      agents: base.agents.map((a, i) => (i === 1 ? { ...a, status: "waiting" as const } : a)),
    };
    await using screen = await render(ui({ projects: [mixed, projects[1]!] }));
    await expect
      .element(screen.getByRole("button", { name: /^Trabalhando.*Cobrança/ }))
      .toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Filtros" }));
    await userEvent.click(screen.getByRole("tab", { name: /^Status/ }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Aguardando você" }));
    await expect.element(screen.getByText("Revisar")).toBeVisible();
    await expect.element(screen.getByText("Corrigir filtro")).not.toBeInTheDocument();
    await expect
      .element(screen.getByRole("button", { name: /^Trabalhando.*Cobrança/ }))
      .not.toBeInTheDocument();
  });

  it("lists projects alphabetically in the filter and narrows them by search", async () => {
    const three = [view("p1", "Zeta", []), view("p2", "álamo", []), view("p3", "Beta", [])];
    await using screen = await render(ui({ projects: three }));
    await userEvent.click(screen.getByRole("button", { name: "Filtros" }));
    const names = () =>
      Array.from(document.querySelectorAll<HTMLElement>("[role=tabpanel] label span.truncate"))
        .map((l) => l.textContent)
        .slice(0, 3);
    expect(names()).toEqual(["álamo", "Beta", "Zeta"]);
    await userEvent.type(screen.getByLabelText("Buscar projeto"), "et");
    expect(names().filter(Boolean)).toEqual(["Beta", "Zeta"]);
    await userEvent.click(screen.getByRole("button", { name: "Nenhum" }));
    await userEvent.clear(screen.getByLabelText("Buscar projeto"));
    await expect.element(screen.getByRole("checkbox", { name: "álamo" })).toBeChecked();
    await expect.element(screen.getByRole("checkbox", { name: "Beta" })).not.toBeChecked();
  });

  it("shows only the selected filter category's options", async () => {
    await using screen = await render(ui());
    await userEvent.click(screen.getByRole("button", { name: "Filtros" }));
    await expect.element(screen.getByLabelText("Buscar projeto")).toBeVisible();
    await userEvent.click(screen.getByRole("tab", { name: /^Atividade/ }));
    await expect.element(screen.getByRole("radio", { name: "Última hora" })).toBeVisible();
    await expect.element(screen.getByLabelText("Buscar projeto")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", { name: /^Status/ }));
    await expect.element(screen.getByRole("checkbox", { name: "Aguardando você" })).toBeVisible();
  });

  it("names the trigger with the active count and jumps tabs with Home and End", async () => {
    await using screen = await render(ui());
    await userEvent.click(screen.getByRole("button", { name: "Filtros" }));
    await userEvent.click(screen.getByRole("tab", { name: /^Projetos/ }));
    await userEvent.keyboard("{End}");
    await expect.element(screen.getByRole("tab", { name: /^Atividade/ })).toHaveFocus();
    await userEvent.keyboard("{Home}");
    await expect.element(screen.getByRole("tab", { name: /^Projetos/ })).toHaveFocus();
    await userEvent.click(screen.getByRole("tab", { name: /^Atividade/ }));
    await userEvent.click(screen.getByRole("radio", { name: "Última hora" }));
    await expect
      .element(screen.getByRole("button", { name: "Filtros, 1 ativos" }))
      .toBeInTheDocument();
  });

  it("opens Filtros as a bottom sheet below the shell breakpoint", async () => {
    await page.viewport(500, 800);
    try {
      function Harness() {
        const [open, setOpen] = useState(false);
        return (
          <>
            <button onClick={() => setOpen(true)}>Menu</button>
            {ui({ sheetOpen: open, onSheetOpenChange: setOpen })}
          </>
        );
      }
      await using screen = await render(<Harness />);
      await userEvent.click(screen.getByRole("button", { name: "Menu" }));
      await userEvent.click(page.getByRole("button", { name: "Filtros" }));
      const sheet = page.getByRole("dialog", { name: "Filtros" });
      await expect.element(sheet).toBeVisible();
      expect(document.querySelector(".sheet-y")?.getAttribute("data-open")).toBe("true");
      await expect.element(page.getByRole("tab", { name: /^Status/ })).toBeVisible();
    } finally {
      await page.viewport(1280, 720);
    }
  });

  it("draws plan progress as a static ring and shows the now line under the title", async () => {
    const base = view("p1", "Relatórios", ["Sem plano", "Zero", "Metade", "Cheio"]);
    const plans = [null, 0, 1, 2].map((done) =>
      done === null ? null : { completed: done, total: 2, current: null },
    );
    const withPlans = {
      ...base,
      agents: base.agents.map((a, i) => ({
        ...a,
        planProgress: plans[i]!,
        now: i === 2 ? "Escrever testes" : "",
      })),
    };
    await using screen = await render(
      ui({
        projects: [withPlans],
        route: {
          name: "project",
          environmentId,
          projectId: "p1" as ProjectId,
          tab: "conversa",
          threadId: null,
        },
      }),
    );
    const arc = (name: string) =>
      screen
        .getByRole("button", { name: new RegExp(name) })
        .element()
        .querySelector("circle[pathLength]");
    expect(arc("Zero")).toBeNull();
    expect(arc("Metade")?.getAttribute("stroke-dasharray")).toBe("50 100");
    expect(arc("Cheio")?.getAttribute("stroke-dasharray")).toBe("100 100");
    expect(arc("Sem plano")).toBeNull();
    await expect
      .element(screen.getByRole("button", { name: /^Trabalhando.*Sem plano/ }))
      .toBeVisible();
    await expect
      .element(screen.getByRole("img", { name: "Trabalhando, 1 de 2 passos" }))
      .toBeVisible();
    await expect.element(screen.getByText("Escrever testes")).toBeVisible();
  });
});
