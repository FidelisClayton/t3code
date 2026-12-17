// oxlint-disable effecttsgo/global-date -- local calendar math on plain Dates; these helpers run in render and never inside an Effect.
import { ProviderInstanceId } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  dailyCost,
  heatmap,
  hourlyInput,
  limitBars,
  monthWindow,
  pace,
  tokensByModel,
} from "./usage";

const totals = (output: number) => ({
  uncachedInputTokens: 0,
  cachedInputTokens: 0,
  cacheCreationTokens: 0,
  outputTokens: output,
  reasoningTokens: 0,
});

describe("pace", () => {
  it("projects the month from the last 7 days and subtracts the budget", () => {
    const window = monthWindow(new Date(2026, 11, 10, 12).getTime(), 0);
    expect(window).toMatchObject({ sinceDay: "2026-12-01", daysInMonth: 31, elapsedDays: 10 });
    const buckets = Array.from({ length: 10 }, (_, i) => ({
      day: `2026-12-${String(i + 1).padStart(2, "0")}`,
      costUsd: i < 3 ? 100 : 10,
      costSource: "modelPriced" as const,
      unpricedRecords: 0,
    }));
    const result = pace(dailyCost(buckets, window), window, 500);
    expect(result.spent).toBe(370);
    expect(result.dailyAverage).toBe(10);
    expect(result.projected).toBe(370 + 10 * 21);
    expect(result.left).toBe(130);
  });

  it("does not project a past month", () => {
    const window = monthWindow(new Date(2026, 11, 10).getTime(), -1);
    expect(window).toMatchObject({
      sinceDay: "2026-11-01",
      untilDay: "2026-11-30",
      elapsedDays: 30,
    });
    expect(pace([], window, null).projected).toBeNull();
  });
});

describe("tokens and heatmap", () => {
  it("sums tokens per model, largest first", () => {
    const result = tokensByModel([
      { model: "a", totals: totals(5) },
      { model: "b", totals: totals(9) },
      { model: "a", totals: totals(6) },
    ]);
    expect(result).toEqual([
      { model: "a", tokens: 11 },
      { model: "b", tokens: 9 },
    ]);
  });

  it("folds hourly buckets into weekday and local hour and finds the busiest slot", () => {
    const at = (h: number) => new Date(2026, 11, 14, h).toISOString();
    const result = heatmap([
      { hourStart: at(9), totals: totals(3) },
      { hourStart: at(14), totals: totals(8) },
      { hourStart: new Date(2026, 11, 21, 14).toISOString(), totals: totals(4) },
      { totals: totals(99) },
    ]);
    expect(result.busiest).toEqual({ weekday: 1, hour: 14, tokens: 12 });
    expect(result.cells[1]![9]).toBe(3);
  });

  it("asks for an explicit hourly window", () => {
    expect(hourlyInput(new Date(2026, 11, 17, 10).getTime(), 14)).toMatchObject({
      resolution: "hour",
      sinceDay: "2026-12-03",
    });
  });
});

describe("limitBars", () => {
  it("flags a window that runs out before it resets", () => {
    const now = Date.parse("2026-12-17T16:00:00Z");
    const [bar] = limitBars(
      [
        {
          instanceId: ProviderInstanceId.make("claudeAgent"),
          displayName: "Claude",
          usageLimits: {
            checkedAt: "2026-12-17T16:00:00Z",
            windows: [
              {
                id: "s",
                kind: "session",
                label: "janela de 5 h",
                usedPercent: 75,
                resetsAt: "2026-12-17T18:00:00Z",
                windowDurationMins: 300,
              },
            ],
          },
        },
      ],
      now,
    );
    expect(bar!.label).toBe("Claude · janela de 5 h");
    expect(bar!.runsOutAt).toBe(Date.parse("2026-12-17T17:00:00Z"));
  });
});
