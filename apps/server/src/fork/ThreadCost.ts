import {
  ForkThreadCostError,
  type ForkThreadCostInput,
  type ForkThreadCostResult,
  type UsageBucket,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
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
    ) => Effect.Effect<ForkThreadCostResult, ForkThreadCostError>;
  }
>()("t3/fork/ThreadCost") {}

const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const usage = yield* UsageService.UsageService;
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
    const ids = new Set(
      natives.filter(({ driver }) => driver in USAGE_PROVIDER_BY_DRIVER).map((n) => n.nativeId),
    );
    const buckets = ids.size === 0 ? [] : yield* usage.readSessionBuckets(ids);
    return summarizeThreadCost(buckets, natives);
  }, Effect.mapError(fail));

  return ThreadCost.of({ get });
});

export const layer = Layer.effect(ThreadCost, make);
