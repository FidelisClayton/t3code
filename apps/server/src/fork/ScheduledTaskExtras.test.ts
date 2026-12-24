import { assert, it } from "@effect/vitest";
import { ScheduledTaskId } from "@t3tools/contracts/baseSchemas";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";
import * as SqlClient from "effect/sql/SqlClient";

import { runMigrations } from "../persistence/Migrations.ts";
import * as ScheduledTaskExtras from "./ScheduledTaskExtras.ts";

const sqlite = NodeSqliteClient.layer({ filename: ":memory:" });
const layer = it.layer(
  Layer.mergeAll(sqlite, ScheduledTaskExtras.layer.pipe(Layer.provide(sqlite))),
);

layer("ScheduledTaskExtras", (it) => {
  it.effect("skips a recurring task one occurrence, refuses once tasks, notifies", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* runMigrations();
      const extras = yield* ScheduledTaskExtras.ScheduledTaskExtras;
      const notified = yield* Ref.make(0);
      ScheduledTaskExtras.registerChangeNotifier(Ref.update(notified, (n) => n + 1));
      const task = (id: string, schedule: object, enabled: number, nextRunAt: string | null) => sql`
        INSERT INTO scheduled_tasks (
          task_id, title, prompt, enabled, schedule_json, project_id, workspace_strategy_json,
          model_selection_json, runtime_mode, interaction_mode, created_by, creation_source,
          created_at, updated_at, next_run_at, last_run_status, run_count
        ) VALUES (${id}, 't', 'p', ${enabled}, ${JSON.stringify(schedule)}, 'p1', '{}', '{}',
          'full-access', 'default', 'u', 'ui', '2026-12-01T00:00:00.000Z',
          '2026-12-01T00:00:00.000Z', ${nextRunAt}, 'never', 0)
      `;
      yield* task(
        "interval",
        { type: "interval", everyMs: 3_600_000 },
        1,
        "2026-12-20T10:00:00.000Z",
      );
      yield* task(
        "once",
        { type: "once", runAt: "2026-12-20T10:00:00.000Z" },
        1,
        "2026-12-20T10:00:00.000Z",
      );
      yield* task("paused", { type: "interval", everyMs: 3_600_000 }, 0, null);

      const skipped = yield* extras.skipNext({ taskId: ScheduledTaskId.make("interval") });
      assert.equal(skipped.nextRunAt, "2026-12-20T11:00:00.000Z");
      const [stored] = yield* sql<{ next_run_at: string }>`
        SELECT next_run_at FROM scheduled_tasks WHERE task_id = 'interval'`;
      assert.equal(stored?.next_run_at, "2026-12-20T11:00:00.000Z");
      assert.equal(yield* Ref.get(notified), 1);

      for (const id of ["once", "paused", "missing"]) {
        const failure = yield* Effect.flip(extras.skipNext({ taskId: ScheduledTaskId.make(id) }));
        assert.equal(failure._tag, "ForkScheduledTaskExtrasError");
      }
      assert.equal(yield* Ref.get(notified), 1);
    }),
  );

  it.effect("keeps the newest 50 runs per task, newest first, and updates a failed outcome", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* runMigrations();
      const extras = yield* ScheduledTaskExtras.ScheduledTaskExtras;
      const taskId = ScheduledTaskId.make("history");
      for (let index = 0; index < 55; index += 1) {
        yield* ScheduledTaskExtras.recordRunStart(sql, {
          taskId,
          startedAt: `2026-12-01T00:${String(index).padStart(2, "0")}:00.000Z`,
          threadId: index === 54 ? "thread-1" : null,
          outcome: "succeeded",
          error: null,
        });
      }
      yield* ScheduledTaskExtras.recordRunFailure(sql, {
        taskId,
        startedAt: "2026-12-01T00:54:00.000Z",
        error: "boom",
      });
      const { runs } = yield* extras.runs({ taskId, limit: 50 });
      assert.equal(runs.length, 50);
      assert.equal(runs[0]?.startedAt, "2026-12-01T00:54:00.000Z");
      assert.equal(runs[0]?.outcome, "failed");
      assert.equal(runs[0]?.error, "boom");
      assert.equal(runs[0]?.threadId, "thread-1");
      assert.isDefined(runs[0]?.finishedAt);
      assert.isUndefined(runs[1]?.finishedAt);
      yield* ScheduledTaskExtras.recordRunFinish(sql, {
        taskId,
        startedAt: "2026-12-01T00:53:00.000Z",
      });
      const again = yield* extras.runs({ taskId, limit: 2 });
      assert.isDefined(again.runs[1]?.finishedAt);
      assert.equal(runs[49]?.startedAt, "2026-12-01T00:05:00.000Z");
      assert.isUndefined(runs[1]?.threadId);
    }),
  );
});
