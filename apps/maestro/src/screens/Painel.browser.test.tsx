// oxlint-disable t3code/no-mock-soup-in-tests -- This test stubs the live T3 server connection and state hooks, which a browser test cannot run.
import type { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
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
      nowSource: "computed" as const,
      nowAt: null,
      lastRunAt: null,
      latestActivityAt: "2026-12-09T10:00:00.000Z",
      model: "m",
      planProgress: null,
    })),
    segments: { shown: agents.map(() => status), more: 0 },
    line: null,
  } satisfies ProjectView;
}

const FIRST_USE: ResumeState = { recap: null, leftAt: null, since: [], target: null, minutes: 0 };

afterEach(() => vi.useRealTimers());

beforeEach(() => {
  localStorage.clear();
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
      recap: null,
      leftAt: null,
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

  it("shows the supervisor line of the tarefa with its age, else the first agent's line", async () => {
    const now = Date.parse("2026-12-09T12:00:00.000Z");
    vi.setSystemTime(now);
    const [first, second] = projectsState.current.projects as ProjectView[];
    projectsState.current = {
      ready: true,
      projects: [
        { ...first!, line: { text: "Filtro quase pronto", at: now - 3 * 60_000 } },
        {
          ...second!,
          agents: second!.agents.map((a) => ({
            ...a,
            now: "Escrevendo o relatório",
            nowSource: "supervisor" as const,
            nowAt: now - 7 * 60_000,
          })),
        },
      ],
    };
    await using screen = await render(<Painel />);
    await expect.element(screen.getByText("Filtro quase pronto")).toBeVisible();
    await expect.element(screen.getByText(/há 3 min/)).toBeVisible();
    await expect.element(screen.getByText("Escrevendo o relatório")).toBeVisible();
    await expect.element(screen.getByText(/há 7 min/)).toBeVisible();
    await expect.element(screen.getByText("Rodando testes")).not.toBeInTheDocument();
  });

  it("shows the recap prose above the computed list", async () => {
    resumeState.current = {
      ...FIRST_USE,
      recap: "Duas tarefas avançaram enquanto você estava fora.",
      leftAt: "2026-12-09T10:00:00.000Z",
      target: { route: "#/p/env/p1/conversa/p1-a1" },
      minutes: 12,
    } satisfies ResumeState;
    await using screen = await render(<Painel />);
    await expect
      .element(screen.getByText("Duas tarefas avançaram enquanto você estava fora."))
      .toBeVisible();
  });

  it("shows the empty state with the CLI command when there are no projects", async () => {
    projectsState.current = { ready: true, projects: [] };
    await using screen = await render(<Painel />);
    await expect.element(screen.getByText(/project add/)).toBeVisible();
  });

  it("switches to the board and remembers the choice", async () => {
    await using screen = await render(<Painel />);
    await userEvent.click(screen.getByRole("button", { name: "Quadro" }));
    expect(localStorage.getItem("maestro.painel.view")).toBe("quadro");
    for (const name of ["Precisa de você", "Trabalhando", "Com erro", "Concluídas"]) {
      await expect.element(screen.getByRole("region", { name })).toBeVisible();
    }
    await userEvent.click(screen.getByRole("button", { name: "Tabela" }));
    expect(localStorage.getItem("maestro.painel.view")).toBe("tabela");
  });

  it("starts on the board when the choice was saved and hides the checklist once dismissed", async () => {
    localStorage.setItem("maestro.painel.view", "quadro");
    await using screen = await render(<Painel />);
    await expect.element(screen.getByRole("region", { name: "Trabalhando" })).toBeVisible();
    await expect.element(screen.getByRole("region", { name: "Primeiros passos" })).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Dispensar primeiros passos" }));
    await expect
      .element(screen.getByRole("region", { name: "Primeiros passos" }))
      .not.toBeInTheDocument();
    expect(localStorage.getItem("maestro.firstRun.dismissed")).toBe("true");
  });
});
