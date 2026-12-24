/* oxlint-disable t3code/no-mock-soup-in-tests -- App needs a live environment; the test scripts its state modules */
import type { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../test/render";
import { AppAtomRegistryProvider } from "~/state/registry";
import type { ProjectView } from "~/state/projects";

const environmentId = "env" as EnvironmentId;

const project = {
  project: { environmentId, id: "p1" as ProjectId, title: "Relatórios", workspaceRoot: "/w/p1" },
  status: "working",
  agents: [
    {
      environmentId,
      id: "a1" as ThreadId,
      projectId: "p1" as ProjectId,
      title: "Corrigir filtro",
      status: "working",
      now: "Rodando testes com um texto bem comprido para forçar a quebra de linha",
      nowSource: "computed" as const,
      nowAt: null,
      lastRunAt: null,
      latestActivityAt: "2026-12-09T10:00:00.000Z",
      model: "m",
      planProgress: null,
    },
  ],
  segments: { shown: ["working" as const], more: 0 },
  line: null,
} satisfies ProjectView;

vi.mock("~/components/ConnectionBanner", () => ({ ConnectionBanner: () => null }));
vi.mock("~/components/Inspector", () => ({
  Inspector: () => <aside aria-label="Ao vivo">ao vivo</aside>,
}));
vi.mock("~/components/ResumeCard", () => ({ ResumeCard: () => null }));
vi.mock("~/state/connection", () => ({ useConnection: () => "connected" }));
vi.mock("~/state/inbox", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/state/inbox")>()),
  useInbox: () => [],
  useHeldKeys: () => new Set(),
  useInboxCount: () => 0,
}));
vi.mock("~/state/projects", () => ({ useProjects: () => ({ ready: true, projects: [project] }) }));
vi.mock("~/state/resume", () => ({
  saveLastRoute: vi.fn(),
  trackResume: () => () => {},
  useResume: () => ({ recap: null, leftAt: null, since: [], target: null, minutes: 0 }),
}));
vi.mock("~/state/shell", () => ({ useSidebar: () => ({}) }));

import { App } from "./App";

beforeEach(async () => {
  localStorage.clear();
  window.location.hash = "#/";
  await page.viewport(390, 800);
});

afterEach(() => page.viewport(1280, 720));

it("fits the Painel in 390 px and opens the sidebar and the live panel as sheets", async () => {
  await using screen = await render(
    <AppAtomRegistryProvider>
      <App />
    </AppAtomRegistryProvider>,
  );
  await expect.element(screen.getByRole("button", { name: "Abrir menu" })).toBeVisible();
  const root = document.documentElement;
  expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);

  await expect
    .element(page.getByRole("textbox", { name: "Buscar tarefas" }))
    .not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Abrir menu" }));
  await expect.element(page.getByRole("textbox", { name: "Buscar tarefas" })).toBeVisible();

  await userEvent.keyboard("{Escape}");
  await expect
    .element(page.getByRole("textbox", { name: "Buscar tarefas" }))
    .not.toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "Ao vivo" }));
  await expect.element(page.getByText("ao vivo")).toBeVisible();
});

it("moves focus into the menu sheet when it opens from the keyboard, and closes with the X", async () => {
  await using screen = await render(
    <AppAtomRegistryProvider>
      <App />
    </AppAtomRegistryProvider>,
  );
  screen.getByRole("button", { name: "Abrir menu" }).element().focus();
  await userEvent.keyboard("{Enter}");
  const dialog = page.getByRole("dialog", { name: "Menu" });
  await expect.element(dialog).toBeVisible();
  await expect.poll(() => dialog.element().contains(document.activeElement)).toBe(true);

  await userEvent.click(dialog.getByRole("button", { name: "Fechar" }));
  await expect
    .element(page.getByRole("textbox", { name: "Buscar tarefas" }))
    .not.toBeInTheDocument();
});
