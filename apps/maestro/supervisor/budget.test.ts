import { assert, it } from "@effect/vitest";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import * as Effect from "effect/Effect";

import type { HaikuResult } from "./haiku.ts";
import { makeBudget } from "./budget.ts";

const HOUR = 3_600_000;
const ok: HaikuResult = { status: "ok", value: {} };

const setup = (start = 1_000_000) => {
  const clock = { now: start };
  const pauses: Array<number | null> = [];
  return {
    clock,
    pauses,
    make: makeBudget({
      now: () => clock.now,
      setPause: (until) => Effect.sync(() => void pauses.push(until)),
    }),
  };
};
const run = <A, E>(effect: Effect.Effect<A, E, import("effect/sql/SqlClient").SqlClient>) =>
  effect.pipe(Effect.provide(NodeSqliteClient.layer({ filename: ":memory:" })));

it.effect("the 61st call within an hour is refused, and the count survives a restart", () =>
  run(
    Effect.gen(function* () {
      const s = setup();
      const first = yield* s.make;
      for (let i = 0; i < 60; i++) {
        s.clock.now += 1000;
        assert.deepStrictEqual(yield* first.run("request", Effect.succeed(ok)), ok);
      }
      const restarted = yield* s.make;
      assert.deepStrictEqual(yield* restarted.run("request", Effect.succeed(ok)), {
        status: "refused",
      });
      s.clock.now += HOUR;
      assert.deepStrictEqual(yield* restarted.run("request", Effect.succeed(ok)), ok);
    }),
  ),
);

it.effect("the 41st agent-line call is refused while a recap is still allowed", () =>
  run(
    Effect.gen(function* () {
      const budget = yield* setup().make;
      for (let i = 0; i < 40; i++) yield* budget.run("agent", Effect.succeed(ok));
      assert.deepStrictEqual(yield* budget.run("agent", Effect.succeed(ok)), { status: "refused" });
      assert.deepStrictEqual(yield* budget.run("recap", Effect.succeed(ok)), ok);
    }),
  ),
);

it.effect("the last 5 calls of the hour are kept for requests", () =>
  run(
    Effect.gen(function* () {
      const budget = yield* setup().make;
      for (let i = 0; i < 55; i++) yield* budget.run("tarefa", Effect.succeed(ok));
      assert.deepStrictEqual(yield* budget.run("tarefa", Effect.succeed(ok)), {
        status: "refused",
      });
      assert.deepStrictEqual(yield* budget.run("request", Effect.succeed(ok)), ok);
    }),
  ),
);

it.effect("a rate limit pauses until the reset, or 30 minutes, and resuming clears the pause", () =>
  run(
    Effect.gen(function* () {
      const s = setup(1_000_000);
      const budget = yield* s.make;
      yield* budget.run("request", Effect.succeed<HaikuResult>({ status: "rate-limited" }));
      assert.deepStrictEqual(s.pauses, [1_000_000 + 30 * 60_000]);
      assert.deepStrictEqual(yield* budget.run("request", Effect.succeed(ok)), {
        status: "refused",
      });

      s.clock.now = 1_000_000 + 30 * 60_000;
      assert.deepStrictEqual(yield* budget.run("request", Effect.succeed(ok)), ok);
      assert.deepStrictEqual(s.pauses.at(-1), null);

      yield* budget.run(
        "request",
        Effect.succeed<HaikuResult>({ status: "rate-limited", resetAt: s.clock.now + 5000 }),
      );
      assert.deepStrictEqual(s.pauses.at(-1), s.clock.now + 5000);
    }),
  ),
);

it.effect("only one call runs at a time", () =>
  run(
    Effect.gen(function* () {
      const budget = yield* setup().make;
      let active = 0;
      let peak = 0;
      const call = Effect.gen(function* () {
        active++;
        peak = Math.max(peak, active);
        yield* Effect.yieldNow;
        active--;
        return ok;
      });
      yield* Effect.all([budget.run("request", call), budget.run("recap", call)], {
        concurrency: 2,
      });
      assert.strictEqual(peak, 1);
    }),
  ),
);
