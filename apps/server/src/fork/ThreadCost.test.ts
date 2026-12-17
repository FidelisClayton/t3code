import { describe, expect, it } from "@effect/vitest";
import type { UsageRecord } from "@t3tools/provider-core/server/usage";

import { UsageAggregator } from "../usage/usageAggregation.ts";
import type { RateTable } from "../usage/usagePricing.ts";
import { summarizeThreadCost } from "./ThreadCost.ts";

const tokenRates = {
  inputCostPerToken: 1e-5,
  outputCostPerToken: 5e-5,
  cacheReadCostPerToken: 1e-6,
  cacheCreationCostPerToken: 1.25e-5,
  cacheCreation1hCostPerToken: 2e-5,
  fast: null,
  ultrafast: null,
  contextTiers: [],
};
const rates: RateTable = new Map([["claude-fable-5", tokenRates]]);

const record = (overrides: Partial<UsageRecord>): UsageRecord => ({
  provider: "claude",
  timestampMs: Date.parse("2026-08-07T04:05:13.944Z"),
  model: "claude-fable-5",
  sessionId: "native-1",
  totals: {
    uncachedInputTokens: 100,
    cachedInputTokens: 1000,
    cacheCreationTokens: 10,
    outputTokens: 50,
    reasoningTokens: 0,
  },
  reportedCostUsd: null,
  speed: "standard",
  dedupeKey: null,
  ...overrides,
});

// Mirrors UsageService.readSessionBuckets: only the thread's native session ids reach the aggregator.
const bucketsFor = (ids: ReadonlySet<string>, records: readonly UsageRecord[]) => {
  const aggregator = new UsageAggregator({
    timeZone: "UTC",
    sinceDay: "2020-01-01",
    untilDay: "2026-12-31",
    resolution: "day",
    rates,
  });
  for (const item of records) if (ids.has(item.sessionId)) aggregator.add(item);
  return aggregator.finish().buckets;
};

describe("summarizeThreadCost", () => {
  it("sums every native id of a thread, sidechain files included, and prices per model", () => {
    const records = [
      record({ sessionId: "native-1" }),
      // A Claude sidechain file carries the parent's sessionId, so it is one more record.
      record({ sessionId: "native-1" }),
      // A forked provider thread has its own native id.
      record({ sessionId: "native-2" }),
      record({ sessionId: "other-thread" }),
    ];
    const natives = [
      { driver: "claudeAgent", nativeId: "native-1" },
      { driver: "claudeAgent", nativeId: "native-2" },
    ];
    const result = summarizeThreadCost(
      bucketsFor(new Set(["native-1", "native-2"]), records),
      natives,
    );
    expect(result.unmappedProviders).toEqual([]);
    expect(result.models).toHaveLength(1);
    expect(result.models[0]).toMatchObject({
      provider: "claude",
      model: "claude-fable-5",
      inputTokens: 300,
      outputTokens: 150,
      cacheReadTokens: 3000,
      cacheWriteTokens: 30,
    });
    expect(result.models[0]?.costUsd).toBeCloseTo(
      3 * (100 * 1e-5 + 1000 * 1e-6 + 10 * 1.25e-5 + 50 * 5e-5),
    );
  });

  it("leaves costUsd out for an unpriced model instead of reporting zero", () => {
    const records = [record({}), record({ model: "mystery-model" })];
    const result = summarizeThreadCost(bucketsFor(new Set(["native-1"]), records), [
      { driver: "claudeAgent", nativeId: "native-1" },
    ]);
    const mystery = result.models.find((row) => row.model === "mystery-model");
    expect(mystery?.inputTokens).toBe(100);
    expect(mystery && "costUsd" in mystery).toBe(false);
    expect(result.models.find((row) => row.model === "claude-fable-5")?.costUsd).toBeGreaterThan(0);
  });

  it("reports providers it cannot map and ignores their usage", () => {
    const result = summarizeThreadCost(
      bucketsFor(new Set(["x"]), [record({ provider: "opencode", sessionId: "x" })]),
      [{ driver: "opencode", nativeId: "x" }],
    );
    expect(result).toEqual({ models: [], unmappedProviders: ["opencode"] });
  });
});
