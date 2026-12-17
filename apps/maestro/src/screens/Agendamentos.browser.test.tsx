import { EnvironmentId, ProjectId, ScheduledTaskId } from "@t3tools/contracts";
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
const view = (onRun = vi.fn(async () => ok), onSetEnabled = vi.fn(async () => ok)) => ({
  onRun,
  onSetEnabled,
  ui: (
    <AgendamentosView
      schedules={{ ready: true, failed: false, items }}
      onRun={onRun}
      onSetEnabled={onSetEnabled}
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
});
