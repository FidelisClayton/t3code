import type { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { render } from "../../test/render";
import type { ProjectView } from "~/state/projects";
import type { ResumeState } from "~/state/resume";
import { Painel } from "./Painel";

const environmentId = "env" as EnvironmentId;

const { projectsState, resumeState } = vi.hoisted(() => ({
  projectsState: { current: { ready: true, projects: [] as unknown[] } },
  resumeState: { current: {} as unknown },
}));

vi.mock("~/state/projects", () => ({ useProjects: () => projectsState.current }));
vi.mock("~/state/resume", () => ({ useResume: () => resumeState.current }));

function view(id: string, title: string, status: ProjectView["status"], agents: string[]) {
  return {
    project: { environmentId, id: id as ProjectId, title, workspaceRoot: `/w/${id}` },
    status,
    agents: agents.map((agentTitle, i) => ({
      environmentId,
      id: `${id}-a${i}` as ThreadId,
      projectId: id as ProjectId,
      title: agentTitle,
      status,
      now: "Rodando testes",
      lastRunAt: null,
      latestActivityAt: "2026-12-09T10:00:00.000Z",
      model: "m",
      planProgress: null,
    })),
    segments: { shown: agents.map(() => status), more: 0 },
  } satisfies ProjectView;
}

const FIRST_USE: ResumeState = { since: [], target: null, minutes: 0 };

beforeEach(() => {
  window.location.hash = "#/";
  projectsState.current = {
    ready: true,
    projects: [
      view("p1", "Relatórios", "working", ["Corrigir filtro", "Ajustar CSV"]),
      view("p2", "Cobrança", "waiting", ["Exportar"]),
    ],
  };
  resumeState.current = FIRST_USE;
});

describe("Painel", () => {
  it("shows both agents of a tarefa and opens the conversa from a working row", async () => {
    await using screen = await render(<Painel />);
    await expect
      .element(screen.getByRole("img", { name: "2 agentes em andamento" }))
      .toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Relatórios" }));
    expect(window.location.hash).toBe("#/p/env/p1/conversa/p1-a0");
  });

  it("sends a waiting tarefa's pill to the caixa", async () => {
    await using screen = await render(<Painel />);
    await userEvent.click(screen.getByRole("button", { name: "Aguardando você" }));
    expect(window.location.hash).toBe("#/caixa");
  });

  it("reads 'Você está aqui' and hides 'Desde que você saiu' on first use", async () => {
    await using screen = await render(<Painel />);
    await expect.element(screen.getByText("Você está aqui")).toBeVisible();
    await expect.element(screen.getByText("Desde que você saiu")).not.toBeInTheDocument();
  });

  it("names the agent at the resume target and returns there", async () => {
    resumeState.current = {
      since: [
        {
          environmentId,
          threadId: "p2-a0" as ThreadId,
          projectId: "p2" as ProjectId,
          title: "Exportar",
          change: "finished",
          at: "2026-12-09T10:00:00.000Z",
        },
      ],
      target: { route: "#/p/env/p1/conversa/p1-a1" },
      minutes: 12,
    } satisfies ResumeState;
    await using screen = await render(<Painel />);
    await expect.element(screen.getByText("Você parou aqui")).toBeVisible();
    await expect.element(screen.getByText("Ajustar CSV")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: /Retomar/ }));
    expect(window.location.hash).toBe("#/p/env/p1/conversa/p1-a1");
    await userEvent.click(screen.getByRole("button", { name: /Exportar/ }));
    expect(window.location.hash).toBe("#/p/env/p2/conversa/p2-a0");
  });

  it("shows the empty state with the CLI command when there are no projects", async () => {
    projectsState.current = { ready: true, projects: [] };
    await using screen = await render(<Painel />);
    await expect.element(screen.getByText(/project add/)).toBeVisible();
  });
});
