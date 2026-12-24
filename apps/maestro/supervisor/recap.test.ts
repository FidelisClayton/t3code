import { assert, it } from "@effect/vitest";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import type * as SqlError from "effect/sql/SqlError";
import * as TestClock from "effect/testing/TestClock";

import { makeBudget } from "./budget.ts";
import type { HaikuResult } from "./haiku.ts";
import { makeQueue } from "./pipeline.ts";
import { makeRecap } from "./recap.ts";
import { makeStore } from "./store.ts";

const MIN = 60_000;

const withSetup = <A, E>(
  bootedAt: number,
  body: (s: {
    beat: Effect.Effect<void, SqlError.SqlError>;
    store: Effect.Success<typeof makeStore>;
    prompts: string[];
    runDue: Effect.Effect<void>;
    jobs: () => number;
    clock: Clock.Clock;
  }) => Effect.Effect<A, E>,
) =>
  Effect.gen(function* () {
    const clock = yield* Clock.Clock;
    const store = yield* makeStore;
    const budget = yield* makeBudget({
      now: () => clock.currentTimeMillisUnsafe(),
      setPause: store.setHaikuPause,
    });
    const queue = makeQueue();
    const prompts: string[] = [];
    const recap = makeRecap({
      store,
      queue,
      budget,
      haiku: {
        run: (prompt) =>
          Effect.sync((): HaikuResult => {
            prompts.push(prompt);
            return { status: "ok", value: { recap: "Tudo certo" } };
          }),
      },
      bootedAt,
      describe: (id) => `agente ${id}`,
    });
    return yield* body({
      beat: Effect.suspend(() => recap.heartbeat(clock.currentTimeMillisUnsafe())),
      store,
      prompts,
      runDue: queue.runDue,
      jobs: () => queue.list().length,
      clock,
    });
  }).pipe(Effect.provide(NodeSqliteClient.layer({ filename: ":memory:" })));

it.effect("heartbeats that stop for 6 minutes write one recap, a 2-minute gap writes none", () =>
  withSetup(0, (s) =>
    Effect.gen(function* () {
      yield* TestClock.adjust(10 * MIN);
      yield* s.beat;
      const left = s.clock.currentTimeMillisUnsafe();
      yield* TestClock.adjust(2 * MIN);
      yield* s.beat;
      assert.strictEqual(s.jobs(), 0);
      yield* s.store.recordTransition({
        threadId: "t1",
        tarefaId: "p1",
        at: left + 3 * MIN,
        kind: "run-completed",
        requestId: null,
      });
      yield* TestClock.adjust(6 * MIN);
      yield* s.beat;
      assert.strictEqual(s.jobs(), 1);
      yield* s.runDue;
      const recaps = (yield* s.store.snapshot).recaps;
      assert.strictEqual(recaps.length, 1);
      assert.strictEqual(recaps[0]?.text, "Tudo certo");
      assert.strictEqual(recaps[0]?.leftAt, left + 2 * MIN);
      assert.strictEqual(recaps[0]?.hole, false);
      assert.isTrue(s.prompts[0]?.includes("agente t1"));
    }),
  ),
);

it.effect("a supervisor that started during the absence says so in the prompt and the row", () =>
  withSetup(14 * MIN, (s) =>
    Effect.gen(function* () {
      yield* TestClock.adjust(10 * MIN);
      yield* s.beat;
      yield* s.store.recordTransition({
        threadId: "t1",
        tarefaId: "p1",
        at: s.clock.currentTimeMillisUnsafe() + MIN,
        kind: "request-opened",
        requestId: "q1",
      });
      yield* TestClock.adjust(20 * MIN);
      yield* s.beat;
      yield* s.runDue;
      assert.strictEqual((yield* s.store.snapshot).recaps[0]?.hole, true);
      assert.isTrue(s.prompts[0]?.includes("fora do ar"));
    }),
  ),
);

it.effect("an absence with no events writes a recap without calling Haiku", () =>
  withSetup(0, (s) =>
    Effect.gen(function* () {
      yield* TestClock.adjust(10 * MIN);
      yield* s.beat;
      yield* TestClock.adjust(10 * MIN);
      yield* s.beat;
      yield* s.runDue;
      assert.strictEqual(s.prompts.length, 0);
      assert.strictEqual((yield* s.store.snapshot).recaps.length, 1);
    }),
  ),
);
