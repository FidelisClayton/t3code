// oxlint-disable t3code/no-mock-soup-in-tests -- This test stubs the live T3 server connection and state hooks, which a browser test cannot run.
import type { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/styles.css";
import { render } from "../../test/render";
import { useShortcuts } from "~/lib/keys";
import type { ProjectView } from "~/state/projects";
import type { ResumeState } from "~/state/resume";
import { ResumeCard } from "./ResumeCard";
import { Toolbar } from "./Toolbar";

const environmentId = "env" as EnvironmentId;

const state = vi.hoisted(() => ({
  resume: {} as unknown,
  projects: [] as unknown[],
  inbox: 0,
}));

vi.mock("~/state/resume", () => ({
  useResume: () => state.resume,
  readAnchor: () => ({ leftAt: "2026-12-09T12:30:00.000Z", returnedAt: null, lastRoute: null }),
}));
vi.mock("~/state/projects", () => ({
  useProjects: () => ({ ready: true, projects: state.projects }),
}));
vi.mock("~/state/inbox", () => ({
  useInboxCount: () => state.inbox,
  useHeldKeys: () => new Set<string>(),
}));

function view(id: string, title: string, agents: string[]): ProjectView {
  return {
    project: { environmentId, id: id as ProjectId, title, workspaceRoot: `/w/${id}` },
    status: "working",
    agents: agents.map((agentTitle, i) => ({
      environmentId,
      id: `${id}-a${i}` as ThreadId,
      projectId: id as ProjectId,
      title: agentTitle,
      status: "working",
      now: "",
      nowSource: "computed",
      nowAt: null,
      lastRunAt: null,
      latestActivityAt: "2026-12-09T12:00:00.000Z",
      model: "m",
      planProgress: null,
    })),
    segments: { shown: agents.map(() => "working" as const), more: 0 },
    line: null,
  };
}

const entry = (
  project: string,
  n: number,
  title: string,
  change: "waiting" | "failed" | "finished",
) => ({
  environmentId,
  threadId: `${project}-a${n}` as ThreadId,
  projectId: project as ProjectId,
  title,
  change,
  at: "2026-12-09T12:40:00.000Z",
});

const AWAY: ResumeState = {
  recap: null,
  leftAt: "2026-12-09T12:30:00.000Z",
  since: [
    entry("p1", 0, "Corrigir filtro", "finished"),
    entry("p1", 1, "Ajustar CSV", "waiting"),
    entry("p2", 0, "Exportar", "failed"),
  ],
  target: { route: "#/p/env/p1/conversa/p1-a0" },
  minutes: 42,
};

/** App's wiring: toolbar button and Ctrl+Backspace through `useShortcuts`, plus a composer field. */
function Harness() {
  const [open, setOpen] = useState(false);
  useShortcuts((event) => {
    if (event.ctrlKey && event.key === "Backspace") {
      event.preventDefault();
      setOpen(true);
    }
  });
  return (
    <>
      <Toolbar
        title="Painel"
        inspectorOpen
        onToggleInspector={vi.fn()}
        onResume={() => setOpen(true)}
      />
      <textarea aria-label="Mensagem" />
      <ResumeCard open={open} onClose={() => setOpen(false)} />
    </>
  );
}

beforeEach(() => {
  window.location.hash = "#/";
  state.projects = [
    view("p1", "Relatórios", ["Corrigir filtro", "Ajustar CSV"]),
    view("p2", "Cobrança", ["Exportar"]),
  ];
  state.resume = AWAY;
  state.inbox = 0;
});

describe("ResumeCard", () => {
  it("opens with Ctrl+Backspace on the body but not inside a text field", async () => {
    await using screen = await render(<Harness />);
    await userEvent.click(screen.getByLabelText("Mensagem"));
    await userEvent.keyboard("{Control>}{Backspace}{/Control}");
    await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();

    (document.activeElement as HTMLElement).blur();
    await userEvent.keyboard("{Control>}{Backspace}{/Control}");
    await expect.element(page.getByRole("dialog", { name: /Você parou aqui/ })).toBeVisible();
    expect(page.getByRole("dialog").element().getAttribute("aria-modal")).toBe("true");
  });

  it("shows the header, counts, agents and per-tarefa chips, and filters them", async () => {
    await using screen = await render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: /Onde eu estava/ }));
    const dialog = page.getByRole("dialog");
    await expect.element(dialog.getByText("Corrigir filtro · Relatórios")).toBeVisible();
    await expect.element(dialog.getByText("Desde que você saiu · 42 min")).toBeVisible();
    await expect.element(dialog.getByText(/Ajustar CSV/)).toBeVisible();
    await expect.element(dialog.getByText(/Exportar/)).toBeVisible();

    await userEvent.click(dialog.getByRole("button", { name: "Cobrança" }));
    await expect.element(dialog.getByText(/Ajustar CSV/)).not.toBeInTheDocument();
    await expect.element(dialog.getByText(/Exportar/)).toBeVisible();
  });

  it("puts the supervisor's recap above the list", async () => {
    state.resume = { ...AWAY, recap: "Dois agentes terminaram e um pede aprovação." };
    await using screen = await render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: /Onde eu estava/ }));
    const dialog = page.getByRole("dialog");
    await expect
      .element(dialog.getByText("Dois agentes terminaram e um pede aprovação."))
      .toBeVisible();
    await expect.element(dialog.getByText(/Ajustar CSV/)).toBeVisible();
  });

  it("Retomar navigates to the stored route and closes", async () => {
    await using screen = await render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: /Onde eu estava/ }));
    await userEvent.click(page.getByRole("button", { name: /Retomar/ }));
    expect(window.location.hash).toBe("#/p/env/p1/conversa/p1-a0");
    await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows 'Você está aqui' and no since-list on first use", async () => {
    state.resume = {
      recap: null,
      leftAt: null,
      since: [],
      target: null,
      minutes: 0,
    } satisfies ResumeState;
    await using screen = await render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: /Onde eu estava/ }));
    const dialog = page.getByRole("dialog", { name: /Você está aqui/ });
    await expect.element(dialog).toBeVisible();
    await expect.element(dialog.getByText(/Desde que você saiu/)).not.toBeInTheDocument();
  });

  it("offers the Caixa when requests wait, and Esc closes and returns focus to the trigger", async () => {
    state.inbox = 3;
    await using screen = await render(<Harness />);
    const trigger = screen.getByRole("button", { name: /Onde eu estava/ });
    await userEvent.click(trigger);
    await expect
      .element(page.getByRole("button", { name: "Ver Caixa de decisões (3)" }))
      .toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
    await expect.element(trigger).toHaveFocus();
  });
});
