import type { ScheduledTask } from "@t3tools/contracts/scheduledTask";
import { describe, expect, it } from "vite-plus/test";

import { lineMarks, orderSchedules, relativeTime, rhythmText } from "./scheduleTimeline";

const fixed = (timeOfDay: string, weekdays?: number[]) =>
  ({ type: "fixed_time", timeOfDay, weekdays }) as ScheduledTask["schedule"];
const every = (everyMs: number) => ({ type: "interval", everyMs }) as ScheduledTask["schedule"];

describe("rhythmText", () => {
  it("names the weekday and the time", () => {
    expect(rhythmText(fixed("09:00", [1]))).toBe("toda segunda às 9h");
    expect(rhythmText(fixed("18:30", [6]))).toBe("todo sábado às 18h30");
  });

  it("groups several days", () => {
    expect(rhythmText(fixed("08:00"))).toBe("todo dia às 8h");
    expect(rhythmText(fixed("08:00", [5, 4, 3, 2, 1]))).toBe("de segunda a sexta às 8h");
    expect(rhythmText(fixed("08:00", [0, 6]))).toBe("aos fins de semana às 8h");
    expect(rhythmText(fixed("08:00", [1, 3, 5]))).toBe("segunda, quarta e sexta às 8h");
  });

  it("picks the largest whole unit of an interval", () => {
    expect(rhythmText(every(60_000))).toBe("a cada minuto");
    expect(rhythmText(every(15 * 60_000))).toBe("a cada 15 min");
    expect(rhythmText(every(3_600_000))).toBe("a cada hora");
    expect(rhythmText(every(2 * 3_600_000))).toBe("a cada 2 h");
    expect(rhythmText(every(90 * 60_000))).toBe("a cada 90 min");
    expect(rhythmText(every(3 * 86_400_000))).toBe("a cada 3 dias");
  });

  it("describes a webhook", () => {
    expect(rhythmText({ type: "webhook", signature: null })).toBe("a cada chamada do webhook");
  });
});

describe("relativeTime", () => {
  const now = Date.parse("2026-12-17T12:00:00Z");
  it("reads in pt-BR in both directions", () => {
    expect(relativeTime("2026-12-17T12:00:20Z", now)).toBe("agora");
    expect(relativeTime("2026-12-17T12:05:00Z", now)).toBe("em 5 minutos");
    expect(relativeTime("2026-12-17T10:00:00Z", now)).toBe("há 2 horas");
    expect(relativeTime("2026-12-18T12:00:00Z", now)).toBe("amanhã");
  });
});

const item = (
  id: string,
  enabled: boolean,
  nextRunAt: string | null,
  lastRunAt: string | null = null,
) =>
  ({ task: { id, title: id, enabled, nextRunAt, lastRunAt } }) as never as {
    task: Pick<ScheduledTask, "id" | "title" | "enabled" | "nextRunAt" | "lastRunAt">;
  };

describe("orderSchedules and lineMarks", () => {
  const items = [
    item("pausada", false, null, "2026-12-16T10:00:00Z"),
    item("tarde", true, "2026-12-17T18:00:00Z", "2026-12-16T18:00:00Z"),
    item("cedo", true, "2026-12-17T13:00:00Z"),
    item("sem-proxima", true, null),
  ];

  it("puts active schedules first by next run, paused last", () => {
    expect(orderSchedules(items).map((i) => i.task.id)).toEqual([
      "cedo",
      "tarde",
      "sem-proxima",
      "pausada",
    ]);
  });

  it("puts last runs left and next runs right, skipping paused ones on the right", () => {
    const { past, next } = lineMarks(items);
    expect(past.map((m) => m.item.task.id)).toEqual(["pausada", "tarde"]);
    expect(next.map((m) => m.item.task.id)).toEqual(["cedo", "tarde"]);
  });
});
