// oxlint-disable t3code/no-mock-soup-in-tests -- This test stubs the live T3 server connection and state hooks, which a browser test cannot run.
import type { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { render } from "../../test/render";
import type { ProjectView } from "~/state/projects";
import { Inspector } from "./Inspector";

const environmentId = "env" as EnvironmentId;

const { state } = vi.hoisted(() => ({
  state: { projects: [] as unknown[], prs: [] as unknown[], shells: [] as unknown[] },
}));

vi.mock("@effect/atom-react", () => ({ useAtomValue: () => state.shells }));
vi.mock("~/state/atoms", () => ({
  environmentThreadShells: { quietThreadShellsAtom: {} },
}));

vi.mock("~/state/projects", () => ({
  agentNowLine: (s: { title: string }) => `linha de ${s.title}`,
  useProjects: () => ({ ready: true, projects: state.projects }),
  useProject: (ref: { projectId: string }) =>
    (state.projects as ProjectView[]).find((p) => p.project.id === ref.projectId) ?? null,
}));
vi.mock("~/state/pullRequests", () => ({ usePullRequests: () => state.prs }));

function view(id: string, title: string, agents: Array<[string, ProjectView["status"]]>) {
  return {
    project: { environmentId, id: id as ProjectId, title, workspaceRoot: `/w/${id}` },
    status: agents[0]![1],
    agents: agents.map(([agentTitle, status], i) => ({
      environmentId,
      id: `${id}-a${i}` as ThreadId,
      projectId: id as ProjectId,
      title: agentTitle,
      status,
      now: "Aguardando aprovação",
      nowSource: "computed" as const,
      nowAt: null,
      lastRunAt: null,
      latestActivityAt: "2026-12-09T10:00:00.000Z",
      model: "gpt-5",
      planProgress: { completed: 2, total: 5, current: "Rodar testes" },
    })),
    segments: { shown: agents.map(([, s]) => s), more: 0 },
    line: null,
  } satisfies ProjectView;
}

beforeEach(() => {
  state.projects = [
    view("p1", "Relatórios", [
      ["Corrigir filtro", "waiting"],
      ["Escrever testes", "working"],
    ]),
    view("p2", "Cobrança", [["Exportar", "working"]]),
  ];
  state.prs = [];
  state.shells = [];
  window.location.hash = "";
});

describe("Inspector", () => {
  it("lists working and waiting agents across tarefas when none is open", async () => {
    await using screen = await render(<Inspector route={{ name: "home" }} />);
    await expect.element(screen.getByText("Relatórios")).toBeVisible();
    await expect.element(screen.getByText("Cobrança")).toBeVisible();
    await expect.element(screen.getByText("Corrigir filtro")).toBeVisible();
    await expect.element(screen.getByText("Exportar")).toBeVisible();
    await expect.element(screen.getByText("Trabalhando").first()).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: /Exportar/ }));
    expect(window.location.hash).toBe("#/p/env/p2/conversa/p2-a0");
  });

  it("opens a waiting agent's Caixa entry from the open tarefa", async () => {
    await using screen = await render(
      <Inspector
        route={{
          name: "project",
          environmentId,
          projectId: "p1" as ProjectId,
          tab: "conversa",
          threadId: null,
        }}
      />,
    );
    const waiting = screen.getByRole("region", { name: "Espera você" });
    await userEvent.click(waiting.getByRole("button", { name: /Corrigir filtro/ }));
    expect(window.location.hash).toBe("#/caixa/env/p1-a0");
    await expect.element(screen.getByText("2 de 5 passos · Rodar testes").first()).toBeVisible();
  });

  it("shows only the open thread when the route has a threadId", async () => {
    await using screen = await render(
      <Inspector
        route={{
          name: "project",
          environmentId,
          projectId: "p1" as ProjectId,
          tab: "conversa",
          threadId: "p1-a1" as ThreadId,
        }}
      />,
    );
    await expect.element(screen.getByText("Escrever testes").first()).toBeVisible();
    await expect.element(screen.getByText("Corrigir filtro")).not.toBeInTheDocument();
  });

  it("lists the open thread's sub-agents, waiting first, and omits the section without any", async () => {
    const child = (id: string, title: string, parent: string, waiting: boolean) => ({
      environmentId,
      id,
      projectId: "p1",
      title,
      archivedAt: null,
      hasPendingApprovals: waiting,
      hasPendingUserInput: false,
      pendingSubagentRequest: null,
      runtime: { status: "running" },
      latestRun: null,
      lastVisitedAt: null,
      pendingBackgroundTasks: [],
      settledOverride: null,
      snoozedUntil: null,
      snoozedAt: null,
      createdAt: "2026-12-09T10:00:00.000Z",
      latestUserMessageAt: null,
      modelSelection: { model: "gpt-5" },
      source: {
        lineage: { parentThreadId: parent, relationshipToParent: "subagent", rootThreadId: parent },
        creationSource: "mcp",
      },
    });
    state.shells = [
      child("c1", "Rodando em segundo plano", "p1-a1", false),
      child("c2", "Revisar migração", "p1-a1", true),
      child("c3", "De outra thread", "p1-a0", false),
    ];
    const route = (threadId: string) => ({
      name: "project" as const,
      environmentId,
      projectId: "p1" as ProjectId,
      tab: "conversa" as const,
      threadId: threadId as ThreadId,
    });
    await using screen = await render(<Inspector route={route("p1-a1")} />);
    const section = screen.getByRole("region", { name: "Sub-agentes" });
    const rows = section.getByRole("button");
    await expect.element(rows.first()).toBeVisible();
    const titles = rows.elements().map((el) => el.firstElementChild?.textContent);
    expect(titles).toEqual(["Revisar migração", "Rodando em segundo plano"]);
    await expect.element(screen.getByText("De outra thread")).not.toBeInTheDocument();
    await userEvent.click(rows.nth(0));
    expect(window.location.hash).toBe("#/caixa/env/c2");
    state.shells = [];
    await using empty = await render(<Inspector route={route("p1-a1")} />);
    await expect
      .element(empty.getByRole("region", { name: "Sub-agentes" }))
      .not.toBeInTheDocument();
  });

  it("shows a pull request's facts and opens it in a new tab", async () => {
    state.prs = [
      {
        url: "https://github.com/o/r/pull/7",
        number: 7,
        snapshot: {
          state: "open",
          title: "Filtro de datas",
          isDraft: false,
          checksState: "passing",
          reviewDecision: "approved",
        },
      },
    ];
    await using screen = await render(
      <Inspector
        route={{
          name: "project",
          environmentId,
          projectId: "p2" as ProjectId,
          tab: "conversa",
          threadId: null,
        }}
      />,
    );
    const anchor = screen.getByRole("link", { name: /#7 Filtro de datas/ });
    await expect.element(anchor).toHaveAttribute("href", "https://github.com/o/r/pull/7");
    await expect.element(anchor).toHaveAttribute("target", "_blank");
    await expect.element(anchor).toHaveAttribute("rel", "noopener noreferrer");
    await expect.element(screen.getByText("Passando")).toBeVisible();
    await expect.element(screen.getByText("Aprovado")).toBeVisible();
  });
});
