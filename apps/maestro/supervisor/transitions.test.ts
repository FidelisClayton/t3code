import { assert, it } from "@effect/vitest";
import type { OrchestrationV2ShellStreamItem } from "@t3tools/contracts/orchestrationV2";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import * as Effect from "effect/Effect";
import type * as SqlClient from "effect/sql/SqlClient";
import type * as SqlError from "effect/sql/SqlError";

import { makeStore } from "./store.ts";
import { makeShellMirror } from "./t3Client.ts";
import { makeTransitions } from "./transitions.ts";

const shell = (over: Record<string, unknown> = {}) => ({
  id: "t1",
  projectId: "p1",
  activeRunId: null,
  status: "idle",
  pendingRuntimeRequest: null,
  lineage: { relationshipToParent: null },
  createdAt: { epochMilliseconds: 0 },
  ...over,
});
const item = (value: unknown) => value as OrchestrationV2ShellStreamItem;
const updated = (over?: Record<string, unknown>) =>
  item({ kind: "thread.updated", sequence: 1, location: "active", thread: shell(over) });
const snapshot = (...threads: ReadonlyArray<ReturnType<typeof shell>>) =>
  item({ kind: "snapshot", snapshot: { projects: [], threads } });

const withSetup = <A, E>(
  body: (setup: {
    feed: (i: OrchestrationV2ShellStreamItem) => Effect.Effect<unknown, SqlError.SqlError>;
    kinds: Effect.Effect<ReadonlyArray<string>, SqlError.SqlError>;
    store: Effect.Success<typeof makeStore>;
  }) => Effect.Effect<A, E, SqlClient.SqlClient>,
) =>
  Effect.gen(function* () {
    const store = yield* makeStore;
    const mirror = makeShellMirror();
    const engine = makeTransitions(store);
    return yield* body({
      store,
      feed: (i) => Effect.forEach(mirror.apply(i), engine.handle),
      kinds: store.snapshot.pipe(Effect.map((s) => s.transitions.map((t) => t.kind))),
    });
  }).pipe(Effect.provide(NodeSqliteClient.layer({ filename: ":memory:" })));

it.effect("records a run once, and nothing when the same shell comes again", () =>
  withSetup(({ feed, kinds, store }) =>
    Effect.gen(function* () {
      yield* feed(snapshot(shell()));
      yield* feed(updated({ activeRunId: "r1", status: "running" }));
      yield* feed(updated({ activeRunId: "r1", status: "running" }));
      yield* feed(updated({ activeRunId: null, status: "completed" }));
      yield* feed(updated({ activeRunId: null, status: "completed" }));
      assert.deepStrictEqual(yield* kinds, ["run-started", "run-completed"]);
      assert.strictEqual((yield* store.snapshot).transitions[0]?.tarefaId, "p1");
    }),
  ),
);

it.effect("a failed run is recorded as failed", () =>
  withSetup(({ feed, kinds }) =>
    Effect.gen(function* () {
      yield* feed(snapshot(shell({ activeRunId: "r1", status: "running" })));
      yield* feed(updated({ activeRunId: null, status: "failed" }));
      assert.deepStrictEqual(yield* kinds, ["run-failed"]);
    }),
  ),
);

it.effect("a request opens and resolves", () =>
  withSetup(({ feed, kinds, store }) =>
    Effect.gen(function* () {
      yield* feed(snapshot(shell()));
      yield* feed(updated({ pendingRuntimeRequest: { id: "req-1" } }));
      yield* feed(updated({ pendingRuntimeRequest: null }));
      assert.deepStrictEqual(yield* kinds, ["request-opened", "request-resolved"]);
      const rows = (yield* store.snapshot).transitions;
      assert.deepStrictEqual(
        rows.map((r) => r.requestId),
        ["req-1", "req-1"],
      );
    }),
  ),
);

it.effect("the first snapshot records nothing for what already runs", () =>
  withSetup(({ feed, kinds }) =>
    Effect.gen(function* () {
      yield* feed(snapshot(shell({ activeRunId: "r1", status: "running" })));
      assert.deepStrictEqual(yield* kinds, []);
    }),
  ),
);

it.effect("a new sub-agent is recorded when it appears live", () =>
  withSetup(({ feed, kinds }) =>
    Effect.gen(function* () {
      yield* feed(snapshot());
      yield* feed(updated({ id: "child", lineage: { relationshipToParent: "subagent" } }));
      assert.deepStrictEqual(yield* kinds, ["subagent-created"]);
    }),
  ),
);

it.effect("removing a thread keeps its transitions", () =>
  withSetup(({ feed, kinds }) =>
    Effect.gen(function* () {
      yield* feed(snapshot(shell()));
      yield* feed(updated({ activeRunId: "r1", status: "running" }));
      yield* feed(
        item({ kind: "thread.removed", sequence: 2, location: "active", threadId: "t1" }),
      );
      assert.deepStrictEqual(yield* kinds, ["run-started"]);
    }),
  ),
);
