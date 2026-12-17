import { assert, describe, it } from "@effect/vitest";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import { ensureForkTables } from "./forkSchema.ts";
import { migrationManifest, runMigrations } from "./Migrations.ts";

const history = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ readonly migration_id: number; readonly name: string }>`
    SELECT migration_id, name FROM effect_sql_migrations ORDER BY migration_id
  `;
  return rows.map((row) => [row.migration_id, row.name] as const);
});

describe("runMigrations", () => {
  const shellIndexNames = Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql<{ readonly name: string }>`
      SELECT name FROM sqlite_master
      WHERE type = 'index' AND name = 'orchestration_v2_projection_turn_items_created_idx'
    `;
    return rows.map((row) => row.name);
  });

  it.effect("creates the shell index outside the migration ledger", () =>
    Effect.gen(function* () {
      yield* runMigrations();

      assert.deepStrictEqual(yield* history, migrationManifest);
      assert.deepStrictEqual(yield* shellIndexNames, [
        "orchestration_v2_projection_turn_items_created_idx",
      ]);
      assert.deepStrictEqual(yield* runMigrations(), []);
    }).pipe(Effect.provide(NodeSqliteClient.layer({ filename: ":memory:" }))),
  );

  it.effect.each([81, 99, 111, 112])(
    "upgrades a fork database that recorded the shell index as migration %i",
    (oldId) =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* runMigrations({ toMigrationInclusive: oldId - 1 });
        yield* sql`
          INSERT INTO effect_sql_migrations (migration_id, name)
          VALUES (${oldId}, 'ThreadCreatedShellIndex')
        `;

        assert.deepStrictEqual(
          yield* runMigrations(),
          migrationManifest.filter(([id]) => id >= oldId),
        );
        assert.deepStrictEqual(yield* history, migrationManifest);
        assert.deepStrictEqual(yield* shellIndexNames, [
          "orchestration_v2_projection_turn_items_created_idx",
        ]);
      }).pipe(Effect.provide(NodeSqliteClient.layer({ filename: ":memory:" }))),
  );

  it.effect("creates the Phase 2 tables and index, and leaves them alone on a second run", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const names = Effect.gen(function* () {
        const rows = yield* sql<{ readonly name: string }>`
          SELECT name FROM sqlite_master
          WHERE name IN (
            'fork_settings_changes',
            'fork_scheduled_task_runs',
            'fork_scheduled_task_runs_task_started_idx',
            'orchestration_v2_projection_turn_items_type_updated_idx'
          )
          ORDER BY name
        `;
        return rows.map((row) => row.name);
      });
      yield* runMigrations();
      const created = yield* names;
      assert.strictEqual(created.length, 4);
      yield* ensureForkTables();
      assert.deepStrictEqual(yield* names, created);
    }).pipe(Effect.provide(NodeSqliteClient.layer({ filename: ":memory:" }))),
  );

  it.effect("adds finished_at to a scheduled run table that lacks it, once", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`
        CREATE TABLE fork_scheduled_task_runs (
          id INTEGER PRIMARY KEY,
          task_id TEXT NOT NULL,
          started_at TEXT NOT NULL,
          thread_id TEXT,
          outcome TEXT NOT NULL,
          error TEXT
        )
      `;
      const columns = Effect.gen(function* () {
        const rows = yield* sql<{ readonly name: string }>`
          PRAGMA table_info(fork_scheduled_task_runs)
        `;
        return rows.filter((row) => row.name === "finished_at").length;
      });
      yield* ensureForkTables();
      yield* ensureForkTables();
      assert.strictEqual(yield* columns, 1);
    }).pipe(Effect.provide(NodeSqliteClient.layer({ filename: ":memory:" }))),
  );
});
