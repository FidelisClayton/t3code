import { assert, it } from "@effect/vitest";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import * as Effect from "effect/Effect";

import type { StreamDelta } from "./contract.ts";
import { makeStore } from "./store.ts";

const run = <A, E>(effect: Effect.Effect<A, E, import("effect/sql/SqlClient").SqlClient>) =>
  effect.pipe(Effect.provide(NodeSqliteClient.layer({ filename: ":memory:" })));

const summary = (id: string, threadId: string | null) =>
  ({
    scope: "agent",
    id,
    threadId,
    text: "Lendo o repositório",
    fingerprint: "f",
    updatedAt: 1,
  }) as const;

it.effect("removing a thread deletes its rows and tells the stream", () =>
  run(
    Effect.gen(function* () {
      const store = yield* makeStore;
      const deltas: StreamDelta[] = [];
      store.subscribe((delta) => deltas.push(delta));
      yield* store.upsertSummary(summary("t1", "t1"));
      yield* store.upsertSummary(summary("t2", "t2"));
      yield* store.upsertVerdict({
        requestId: "r1",
        threadId: "t1",
        verdict: "urgent",
        updatedAt: 1,
      });
      yield* store.recordTransition({
        threadId: "t1",
        tarefaId: "p1",
        at: 1,
        kind: "run-started",
        requestId: null,
      });
      yield* store.removeThread("t1");
      const snapshot = yield* store.snapshot;
      assert.deepStrictEqual(
        snapshot.summaries.map((row) => row.id),
        ["t2"],
      );
      assert.deepStrictEqual(snapshot.verdicts, []);
      // An archived thread is removed too; its event log stays for the Orquestração view.
      assert.strictEqual(snapshot.transitions.length, 1);
      assert.deepStrictEqual(deltas.at(-1), { kind: "removed", threadId: "t1" });
    }),
  ),
);

it.effect("a focus block ends at its duration and can end early", () =>
  run(
    Effect.gen(function* () {
      const store = yield* makeStore;
      const started = yield* store.startFocus(25, 1_000);
      assert.deepStrictEqual(started, {
        startedAt: 1_000,
        endsAt: 1_000 + 25 * 60_000,
        endedAt: null,
      });
      yield* store.endFocus(5_000);
      assert.deepStrictEqual((yield* store.snapshot).focus, { ...started, endedAt: 5_000 });
    }),
  ),
);

it.effect("starting a block while one runs ends the first", () =>
  run(
    Effect.gen(function* () {
      const store = yield* makeStore;
      yield* store.startFocus(25, 1_000);
      const second = yield* store.startFocus(50, 2_000);
      assert.deepStrictEqual((yield* store.snapshot).focus, second);
      assert.strictEqual(second.endedAt, null);
    }),
  ),
);

it.effect("presence keeps the last heartbeat", () =>
  run(
    Effect.gen(function* () {
      const store = yield* makeStore;
      yield* store.heartbeat(10);
      yield* store.heartbeat(40);
      assert.strictEqual(yield* store.lastHeartbeat, 40);
    }),
  ),
);

it.effect("a connection update keeps the Haiku pause and a pause change keeps the connection", () =>
  run(
    Effect.gen(function* () {
      const store = yield* makeStore;
      yield* store.setHaikuPause(5_000);
      yield* store.setHealth({ connection: "conectado" });
      assert.deepStrictEqual((yield* store.snapshot).health, {
        connection: "conectado",
        haikuPausedUntil: 5_000,
      });
      yield* store.setHaikuPause(null);
      assert.deepStrictEqual((yield* store.snapshot).health, { connection: "conectado" });
    }),
  ),
);

it.effect("a recap is stored and sent as a delta", () =>
  run(
    Effect.gen(function* () {
      const store = yield* makeStore;
      const deltas: unknown[] = [];
      store.subscribe((d) => deltas.push(d));
      const row = yield* store.addRecap({ leftAt: 1, returnedAt: 2, text: "resumo", hole: true });
      assert.deepStrictEqual((yield* store.snapshot).recaps, [row]);
      assert.deepStrictEqual(deltas, [{ kind: "recap", row }]);
    }),
  ),
);
