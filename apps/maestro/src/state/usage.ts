// oxlint-disable effecttsgo/global-date -- local calendar math on plain Dates; these helpers run in render and never inside an Effect.
import { useAtomValue } from "@effect/atom-react";
import { type EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { type ServerConfig } from "@t3tools/contracts/server";
import { type UsageBucket, UsageDay, type UsageSummaryInput } from "@t3tools/contracts/usage";
import { elapsedShare } from "@t3tools/shared/usageLimits";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import { serverEnvironment } from "./atoms";

const BUDGET_KEY = "maestro.uso.budget";
const DAY_MS = 86_400_000;

export interface MonthWindow {
  readonly sinceDay: UsageDay;
  readonly untilDay: UsageDay;
  readonly daysInMonth: number;
  /** Days of the month that already count, 1-based; the whole month for a past one. */
  readonly elapsedDays: number;
  readonly current: boolean;
}

const pad = (n: number) => String(n).padStart(2, "0");
const dayString = (year: number, month: number, day: number) =>
  UsageDay.make(`${year}-${pad(month + 1)}-${pad(day)}`);

/** `offset` 0 is the month `now` falls in, -1 the one before. Days are local, as the server buckets by the given time zone. */
export function monthWindow(nowMs: number, offset: 0 | -1): MonthWindow {
  const now = new Date(nowMs);
  const first = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  const year = first.getFullYear();
  const month = first.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const current = offset === 0;
  return {
    sinceDay: dayString(year, month, 1),
    untilDay: dayString(year, month, daysInMonth),
    daysInMonth,
    elapsedDays: current ? now.getDate() : daysInMonth,
    current,
  };
}

export const monthLabel = (window: MonthWindow) =>
  new Date(`${window.sinceDay}T12:00:00`).toLocaleDateString("pt-BR", {
    month: "long",
    year: "numeric",
  });

export const localTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export const monthInput = (window: MonthWindow): UsageSummaryInput => ({
  sinceDay: window.sinceDay,
  untilDay: window.untilDay,
  timeZone: localTimeZone(),
});

const dayOf = (at: Date) => dayString(at.getFullYear(), at.getMonth(), at.getDate());

/** The server rejects an hourly window longer than 14 days. */
export function hourlyInput(nowMs: number): UsageSummaryInput {
  const since = new Date(nowMs - 14 * DAY_MS);
  return {
    sinceDay: dayOf(since),
    untilDay: dayOf(new Date(nowMs)),
    timeZone: localTimeZone(),
    resolution: "hour",
    sinceTime: since.toISOString(),
    untilTime: new Date(nowMs).toISOString(),
  };
}

/** Daily buckets for the last `days` days, today included. */
export function lastDaysInput(nowMs: number, days: number): UsageSummaryInput {
  return {
    sinceDay: dayOf(new Date(nowMs - (days - 1) * DAY_MS)),
    untilDay: dayOf(new Date(nowMs)),
    timeZone: localTimeZone(),
  };
}

type CostBucket = Pick<UsageBucket, "costUsd" | "costSource" | "unpricedRecords"> & {
  readonly day: string;
};

/** Dollars per day of the month, index 0 being the 1st. */
export function dailyCost(buckets: ReadonlyArray<CostBucket>, window: MonthWindow): number[] {
  const days = Array.from({ length: window.daysInMonth }, () => 0);
  for (const bucket of buckets) {
    const index = Number(bucket.day.slice(8, 10)) - 1;
    if (
      bucket.day >= window.sinceDay &&
      bucket.day <= window.untilDay &&
      days[index] !== undefined
    ) {
      days[index] += bucket.costUsd;
    }
  }
  return days;
}

/** Buckets the server could not price, so the total is a floor. */
export const hasUnpriced = (buckets: ReadonlyArray<CostBucket>) =>
  buckets.some((bucket) => bucket.costSource === "unpriced" || bucket.unpricedRecords > 0);

export interface Pace {
  readonly spent: number;
  /** Mean of the last 7 elapsed days, or fewer early in the month. */
  readonly dailyAverage: number;
  /** Spent plus the average for each remaining day; null for a past month. */
  readonly projected: number | null;
  /** Budget minus spent; null with no budget. */
  readonly left: number | null;
  /** Cumulative spend by day, up to the last elapsed one. */
  readonly cumulative: number[];
}

export function pace(
  daily: ReadonlyArray<number>,
  window: MonthWindow,
  budget: number | null,
): Pace {
  const elapsed = daily.slice(0, window.elapsedDays);
  let running = 0;
  const cumulative = elapsed.map((value) => (running += value));
  const spent = running;
  const recent = elapsed.slice(-7);
  const dailyAverage = recent.length === 0 ? 0 : recent.reduce((a, b) => a + b, 0) / recent.length;
  return {
    spent,
    dailyAverage,
    projected: window.current
      ? spent + dailyAverage * (window.daysInMonth - window.elapsedDays)
      : null,
    left: budget === null ? null : budget - spent,
    cumulative,
  };
}

const bucketTokens = ({ totals }: Pick<UsageBucket, "totals">) =>
  totals.uncachedInputTokens +
  totals.cachedInputTokens +
  totals.cacheCreationTokens +
  totals.outputTokens;

export interface ModelTokens {
  readonly model: string;
  readonly tokens: number;
}

/** Tokens per model, largest first. */
export function tokensByModel(
  buckets: ReadonlyArray<Pick<UsageBucket, "model" | "totals">>,
): ModelTokens[] {
  const totals = new Map<string, number>();
  for (const bucket of buckets) {
    totals.set(bucket.model, (totals.get(bucket.model) ?? 0) + bucketTokens(bucket));
  }
  return [...totals]
    .map(([model, tokens]) => ({ model, tokens }))
    .filter((entry) => entry.tokens > 0)
    .sort((a, b) => b.tokens - a.tokens);
}

/** Tokens per day for the last `days` days ending at `untilDay`, split by model. */
export function dailyModelTokens(
  buckets: ReadonlyArray<Pick<UsageBucket, "model" | "totals"> & { readonly day: string }>,
  untilDay: string,
  days: number,
): Array<{ day: string; byModel: Map<string, number> }> {
  const end = new Date(`${untilDay}T12:00:00`);
  const series = Array.from({ length: days }, (_, i) => {
    const date = new Date(end.getTime() - (days - 1 - i) * DAY_MS);
    return {
      day: dayString(date.getFullYear(), date.getMonth(), date.getDate()),
      byModel: new Map<string, number>(),
    };
  });
  const byDay = new Map<string, (typeof series)[number]>(series.map((entry) => [entry.day, entry]));
  for (const bucket of buckets) {
    const entry = byDay.get(bucket.day);
    if (entry)
      entry.byModel.set(
        bucket.model,
        (entry.byModel.get(bucket.model) ?? 0) + bucketTokens(bucket),
      );
  }
  return series;
}

export interface Heatmap {
  /** Tokens by weekday (0 = Sunday) and local hour. */
  readonly cells: number[][];
  readonly max: number;
  readonly busiest: {
    readonly weekday: number;
    readonly hour: number;
    readonly tokens: number;
  } | null;
}

/** Folds hourly buckets into weekday x hour of day, in the viewer's local time. */
export function heatmap(
  buckets: ReadonlyArray<Pick<UsageBucket, "hourStart" | "totals">>,
): Heatmap {
  const cells = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0));
  for (const bucket of buckets) {
    if (bucket.hourStart === undefined) continue;
    const at = new Date(bucket.hourStart);
    if (Number.isNaN(at.getTime())) continue;
    cells[at.getDay()]![at.getHours()]! += bucketTokens(bucket);
  }
  let max = 0;
  let busiest: { weekday: number; hour: number; tokens: number } | null = null;
  for (const [weekday, row] of cells.entries()) {
    for (const [hour, tokens] of row.entries()) {
      if (tokens > max) {
        max = tokens;
        busiest = { weekday, hour, tokens };
      }
    }
  }
  return { cells, max, busiest };
}

export interface LimitBar {
  readonly key: string;
  readonly label: string;
  readonly usedPercent: number;
  readonly resetsAt: string | null;
  /** When the window reaches 100% at its pace so far, only if that comes before it resets and the window's start and length are known. */
  readonly runsOutAt: number | null;
}

type ConfigProvider = ServerConfig["providers"][number];

/** One bar per usage window of every provider that reports limits. */
export function limitBars(
  providers: ReadonlyArray<Pick<ConfigProvider, "instanceId" | "displayName" | "usageLimits">>,
  now: number,
): LimitBar[] {
  return providers.flatMap((provider) =>
    (provider.usageLimits?.windows ?? []).map((window) => {
      const elapsed = elapsedShare(window, now);
      const resets = window.resetsAt === undefined ? null : Date.parse(window.resetsAt);
      let runsOutAt: number | null = null;
      if (
        elapsed !== null &&
        elapsed > 0 &&
        window.usedPercent > 0 &&
        window.usedPercent < 100 &&
        resets !== null &&
        window.windowDurationMins !== undefined
      ) {
        const length = window.windowDurationMins * 60_000;
        const out = resets - length + (length * elapsed * 100) / window.usedPercent;
        if (out < resets) runsOutAt = out;
      }
      return {
        key: `${provider.instanceId}:${window.id}`,
        label: `${provider.displayName ?? provider.instanceId} · ${window.label}`,
        usedPercent: window.usedPercent,
        resetsAt: window.resetsAt ?? null,
        runsOutAt,
      };
    }),
  );
}

/** The slot of the week with the most tokens, as "ter., 14 h". */
export const slotLabel = (weekday: number, hour: number) =>
  `${new Date(2026, 0, 4 + weekday).toLocaleDateString("pt-BR", { weekday: "short" })}, ${hour} h`;

/** localStorage can throw (blocked site data, private windows), so every access is guarded. */
export function readBudget(): number | null {
  try {
    const value = Number(globalThis.localStorage?.getItem(BUDGET_KEY));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

export function writeBudget(value: number | null) {
  try {
    if (value === null) globalThis.localStorage.removeItem(BUDGET_KEY);
    else globalThis.localStorage.setItem(BUDGET_KEY, String(value));
  } catch {
    // Storage is unavailable: the budget lasts until reload.
  }
}

export interface UsageData {
  readonly buckets: ReadonlyArray<UsageBucket>;
  readonly pending: boolean;
  readonly error: boolean;
}

/** A usage window's buckets from the server; `input` must stay stable across renders. */
export function useUsageWindow(environmentId: EnvironmentId, input: UsageSummaryInput): UsageData {
  const result = useAtomValue(serverEnvironment.usageSummary({ environmentId, input }));
  const summary = AsyncResult.getOrElse(result, () => null);
  return {
    buckets: summary?.buckets ?? [],
    pending: summary === null && result._tag !== "Failure",
    error: summary === null && result._tag === "Failure",
  };
}

export const sameDay = (a: number, b: number) =>
  new Date(a).toDateString() === new Date(b).toDateString();
