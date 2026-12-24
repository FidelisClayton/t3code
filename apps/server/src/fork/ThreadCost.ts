import {
  ForkThreadCostError,
  type ForkThreadCostInput,
  type ForkThreadCostResult,
} from "@t3tools/contracts/forkOrchestrationV2";
import { UsageDay, type UsageBucket } from "@t3tools/contracts/usage";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";

import * as UsageService from "../usage/UsageService.ts";

// Provider thread drivers whose native thread id is the session id of the usage transcripts.
const USAGE_PROVIDER_BY_DRIVER: Readonly<Record<string, string>> = {
  claudeAgent: "claude",
  codex: "codex",
};

interface NativeThread {
  readonly driver: string;
  readonly nativeId: string;
}

/** Groups usage buckets by model; a model with any unpriced record gets no `costUsd`. */
export const summarizeThreadCost = (
  buckets: readonly UsageBucket[],
  natives: readonly NativeThread[],
): ForkThreadCostResult => {
  const owned = new Set(natives.flatMap(({ driver }) => USAGE_PROVIDER_BY_DRIVER[driver] ?? []));
  const byModel = new Map<
    string,
    {
      provider: string;
      model: string;
      inputTokens: number;
      outputTokens: number;
      cacheReadTokens: number;
      cacheWriteTokens: number;
      costUsd: number;
      priced: boolean;
    }
  >();
  for (const bucket of buckets) {
    if (!owned.has(bucket.provider)) continue;
    const key = `${bucket.provider}\0${bucket.model}`;
    const row = byModel.get(key) ?? {
      provider: bucket.provider,
      model: bucket.model,
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      costUsd: 0,
      priced: true,
    };
    row.inputTokens += bucket.totals.uncachedInputTokens;
    row.outputTokens += bucket.totals.outputTokens;
    row.cacheReadTokens += bucket.totals.cachedInputTokens;
    row.cacheWriteTokens += bucket.totals.cacheCreationTokens;
    row.costUsd += bucket.costUsd;
    if (bucket.unpricedRecords > 0) row.priced = false;
    byModel.set(key, row);
  }
  return {
    models: [...byModel.values()].map(({ costUsd, priced, ...row }) =>
      priced ? { ...row, costUsd } : row,
    ),
    unmappedProviders: [
      ...new Set(
        natives.flatMap(({ driver }) => (driver in USAGE_PROVIDER_BY_DRIVER ? [] : [driver])),
      ),
    ],
  };
};

export class ThreadCost extends Context.Service<
  ThreadCost,
  {
    readonly get: (
      input: ForkThreadCostInput,
    ) => Effect.Effect<ForkThreadCostResult, ForkThreadCostError, UsageService.UsageService>;
  }
>()("t3/fork/ThreadCost") {}

const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const fail = (cause: unknown) => new ForkThreadCostError({ message: String(cause) });

  const get = Effect.fn("ThreadCost.get")(function* (input: ForkThreadCostInput) {
    // A fork or handoff adds provider threads, so one thread can own several native ids.
    const natives = yield* sql<NativeThread>`
      SELECT DISTINCT
        json_extract(payload_json, '$.nativeThreadRef.driver') AS driver,
        json_extract(payload_json, '$.nativeThreadRef.nativeId') AS nativeId
      FROM orchestration_v2_projection_provider_threads
      WHERE thread_id = ${input.threadId}
        AND json_extract(payload_json, '$.nativeThreadRef.nativeId') IS NOT NULL
    `;
    const [thread] = yield* sql<{ createdAt: string }>`
      SELECT created_at AS createdAt FROM orchestration_v2_projection_threads
      WHERE thread_id = ${input.threadId}
    `;
    const ids = new Set(
      natives.filter(({ driver }) => driver in USAGE_PROVIDER_BY_DRIVER).map((n) => n.nativeId),
    );
    if (ids.size === 0 || thread === undefined) return summarizeThreadCost([], natives);
    // A day of margin covers a turn that straddles midnight in another time zone.
    const since = UsageDay.make(
      DateTime.formatIso(
        DateTime.subtract(DateTime.makeUnsafe(thread.createdAt), { days: 1 }),
      ).slice(0, 10),
    );
    // Resolved per call: building this layer must not require UsageService, which scheduled-task tests omit.
    const usage = yield* UsageService.UsageService;
    const { buckets, accessRequests } = yield* usage.readSessionBuckets(ids, since);
    const result = summarizeThreadCost(buckets, natives);
    const owned = new Set(natives.flatMap(({ driver }) => USAGE_PROVIDER_BY_DRIVER[driver] ?? []));
    const needed = accessRequests.filter((provider) => owned.has(provider));
    return needed.length === 0 ? result : { ...result, usageAccessNeeded: needed };
  }, Effect.mapError(fail));

  return ThreadCost.of({ get });
});

export const layer = Layer.effect(ThreadCost, make);
