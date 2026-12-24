import {
  EnvironmentId,
  ProjectId,
  ScheduledTaskId,
  ThreadId,
} from "@t3tools/contracts/baseSchemas";
import { describe, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { render } from "../../test/render";
import type { ScheduleItem } from "~/state/scheduledTasks";

import { AgendamentosView } from "./Agendamentos";

const environmentId = EnvironmentId.make("env");
const item = (id: string, title: string, nextRunAt: string | null, enabled = true) =>
  ({
    environmentId,
    projectTitle: "Maestro",
    canOperate: true,
    task: {
      id: ScheduledTaskId.make(id),
      title,
      prompt: `Prompt de ${title}`,
      enabled,
      schedule: { type: "fixed_time", timeOfDay: "09:00", weekdays: [1] },
      projectId: ProjectId.make("p"),
      nextRunAt,
      lastRunAt: "2026-12-10T09:00:00.000Z",
      lastRunStatus: "succeeded",
      lastRunError: null,
      runCount: 3,
    },
  }) as unknown as ScheduleItem;

const items = [
  item("b", "Resumo semanal", "2099-12-21T12:00:00.000Z"),
  item("a", "Limpar branches", "2099-12-20T12:00:00.000Z"),
  item("c", "Auditoria", null, false),
];
const ok = { ok: true, value: undefined } as const;
const view = (
  onRun = vi.fn(async () => ok),
  onSetEnabled = vi.fn(async () => ok),
  onSkip = vi.fn(
    async () => ({ ok: true, value: { nextRunAt: "2099-12-27T12:00:00.000Z" } }) as const,
  ),
  onLoadRuns = vi.fn(
    async () =>
      ({
        ok: true,
        value: {
          runs: [
            {
              startedAt: "2026-12-10T09:00:00.000Z",
              outcome: "succeeded",
              finishedAt: "2026-12-10T09:02:14.000Z",
              threadId: ThreadId.make("t-1"),
            },
            { startedAt: "2026-12-03T09:00:00.000Z", outcome: "failed", error: "sem créditos" },
          ],
        },
      }) as const,
  ),
) => ({
  onRun,
  onSetEnabled,
  onSkip,
  onLoadRuns,
  ui: (
    <AgendamentosView
      schedules={{ ready: true, failed: false, items }}
      onRun={onRun}
      onSetEnabled={onSetEnabled}
      onSkip={onSkip}
      onLoadRuns={onLoadRuns}
    />
  ),
});

describe("Agendamentos", () => {
  it("expands the next schedule and keeps the others compact", async () => {
    await using screen = await render(view().ui);
    const next = screen.getByRole("region", { name: "Limpar branches" });
    await expect.element(next.getByText("toda segunda às 9h · Maestro")).toBeVisible();
    await expect.element(next.getByText("Prompt de Limpar branches")).toBeVisible();
    const others = screen.getByRole("list", { name: "Outros agendamentos" });
    await expect.element(others.getByText("Resumo semanal")).toBeVisible();
    await expect.element(others.getByText("Pausada")).toBeVisible();
    await expect.element(others.getByText("Prompt de Resumo semanal")).not.toBeInTheDocument();
  });

  it("pauses and runs through the schedule commands", async () => {
    const { onRun, onSetEnabled, ui } = view();
    await using screen = await render(ui);
    const next = screen.getByRole("region", { name: "Limpar branches" });
    await userEvent.click(next.getByRole("button", { name: "Pausar" }));
    expect(onSetEnabled).toHaveBeenCalledWith(environmentId, "a", false);
    await userEvent.click(next.getByRole("button", { name: "Rodar agora" }));
    expect(onRun).toHaveBeenCalledWith(environmentId, "a");
  });

  it("skips the next run of a recurring schedule", async () => {
    const { onSkip, ui } = view();
    await using screen = await render(ui);
    const next = screen.getByRole("region", { name: "Limpar branches" });
    await userEvent.click(next.getByRole("button", { name: "Pular próxima" }));
    expect(onSkip).toHaveBeenCalledWith(environmentId, { taskId: "a" });
  });

  it("shows the run history with outcome and a link to the thread", async () => {
    const { onLoadRuns, ui } = view();
    await using screen = await render(ui);
    const next = screen.getByRole("region", { name: "Limpar branches" });
    await userEvent.click(next.getByRole("button", { name: "Histórico de Limpar branches" }));
    expect(onLoadRuns).toHaveBeenCalledWith(environmentId, { taskId: "a", limit: 20 });
    const runs = screen.getByRole("list", { name: "Execuções de Limpar branches" });
    await expect.element(runs.getByText("Falhou")).toBeVisible();
    await expect.element(runs.getByText("sem créditos")).toBeVisible();
    await expect.element(runs.getByText("2 min 14 s")).toBeVisible();
    await expect.element(runs.getByRole("link", { name: "Abrir conversa" })).toBeVisible();
  });
});
