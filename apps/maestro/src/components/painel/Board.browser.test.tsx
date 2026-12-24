import type {
  EnvironmentId,
  ProjectId,
  RuntimeRequestId,
  ThreadId,
} from "@t3tools/contracts/baseSchemas";
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import type { AgentView, ProjectView } from "~/state/projects";
import { Board } from "./Board";
import type { CardDetails, PainelDetails } from "./details";

const environmentId = "env" as EnvironmentId;

const agent = (id: string, status: AgentView["status"], title: string): AgentView => ({
  environmentId,
  id: id as ThreadId,
  projectId: "p1" as ProjectId,
  title,
  status,
  now: "Rodando testes",
  nowSource: "computed",
  nowAt: null,
  lastRunAt: null,
  latestActivityAt: "2026-12-09T10:00:00.000Z",
  model: "opus",
  planProgress: id === "a" ? { completed: 3, total: 6, current: null } : null,
});

const projects = [
  {
    project: { environmentId, id: "p1" as ProjectId, title: "Cobrança", workspaceRoot: "/w" },
    status: "waiting",
    agents: [
      agent("a", "waiting", "Publicar branch"),
      agent("b", "waiting", "Responder pergunta"),
      agent("c", "working", "Gerar changelog"),
      agent("d", "error", "Migrar tabela"),
    ],
    segments: { shown: [], more: 0 },
    line: null,
  },
] as unknown as ReadonlyArray<ProjectView>;

const approval = (id: string): [string, CardDetails] => [
  `env:${id}`,
  {
    provider: "Claude",
    error: null,
    approval: { requestId: `r-${id}` as RuntimeRequestId, detail: "git push origin main" },
  },
];

const details: PainelDetails = {
  threadCount: 4,
  byThread: new Map([
    approval("a"),
    approval("b"),
    ["env:d", { provider: "Codex", error: "db:migrate saiu com código 1", approval: null }] as [
      string,
      CardDetails,
    ],
  ]),
};

describe("Board", () => {
  it("opens only the first card that needs you, with its approval buttons", async () => {
    await using screen = await render(<Board projects={projects} details={details} />);
    await expect.element(screen.getByRole("button", { name: "Aprovar" })).toBeVisible();
    await expect.element(screen.getByRole("button", { name: "Recusar" })).toBeVisible();
    await expect.element(screen.getByText("git push origin main")).toBeVisible();
    await expect.element(screen.getByText("etapa 4 de 6")).toBeVisible();
    await expect.element(screen.getByText("Claude · opus").first()).toBeVisible();
    await expect.element(screen.getByRole("button", { name: "Aprovar" })).toHaveLength(1);
  });

  it("shows the failure's error text with a retry button and opens the conversa from a title", async () => {
    await using screen = await render(<Board projects={projects} details={details} />);
    await expect.element(screen.getByText("db:migrate saiu com código 1")).toBeVisible();
    await expect.element(screen.getByRole("button", { name: "Tentar de novo" })).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Gerar changelog" }));
    expect(window.location.hash).toBe("#/p/env/p1/conversa/c");
  });
});
