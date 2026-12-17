import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

// Names the fork once recorded in effect_sql_migrations under ids that upstream later took.
const FORK_MIGRATION_NAMES = ["ThreadCreatedShellIndex"];

const tableExists = Effect.fn("forkSchema.tableExists")(function* (table: string) {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ${table}`;
  return rows.length > 0;
});

export const releaseForkMigrationRows = Effect.fn("forkSchema.releaseForkMigrationRows")(
  function* () {
    if (!(yield* tableExists("effect_sql_migrations"))) return;
    const sql = yield* SqlClient.SqlClient;
    // A fork row at an upstream id makes the Migrator skip or collide with upstream's migration.
    const rows = yield* sql`
      SELECT migration_id FROM effect_sql_migrations WHERE name IN ${sql.in(FORK_MIGRATION_NAMES)}
    `;
    if (rows.length === 0) return;
    yield* sql`DELETE FROM effect_sql_migrations WHERE name IN ${sql.in(FORK_MIGRATION_NAMES)}`;
  },
);

export const ensureForkIndexes = Effect.fn("forkSchema.ensureForkIndexes")(function* () {
  if (!(yield* tableExists("orchestration_v2_projection_turn_items"))) return;
  const sql = yield* SqlClient.SqlClient;
  const indexes = yield* sql`
    SELECT name FROM sqlite_master
    WHERE type = 'index' AND name = 'orchestration_v2_projection_turn_items_created_idx'
  `;
  if (indexes.length > 0) return;
  yield* sql`
    CREATE INDEX IF NOT EXISTS orchestration_v2_projection_turn_items_created_idx
    ON orchestration_v2_projection_turn_items(thread_id)
    WHERE type = 'thread_created'
  `;
});

export const ensureForkTables = Effect.fn("forkSchema.ensureForkTables")(function* () {
  const sql = yield* SqlClient.SqlClient;
  if (yield* tableExists("orchestration_v2_projection_turn_items")) {
    yield* sql`
      CREATE INDEX IF NOT EXISTS orchestration_v2_projection_turn_items_type_updated_idx
      ON orchestration_v2_projection_turn_items(type, updated_at)
    `;
  }
  yield* sql`
    CREATE TABLE IF NOT EXISTS fork_settings_changes (
      id INTEGER PRIMARY KEY,
      at TEXT NOT NULL,
      session_id TEXT,
      subject TEXT,
      key TEXT NOT NULL,
      old_json TEXT,
      new_json TEXT
    )
  `;
  yield* sql`
    CREATE TABLE IF NOT EXISTS fork_scheduled_task_runs (
      id INTEGER PRIMARY KEY,
      task_id TEXT NOT NULL,
      started_at TEXT NOT NULL,
      thread_id TEXT,
      outcome TEXT NOT NULL,
      error TEXT,
      finished_at TEXT
    )
  `;
  const columns = yield* sql<{
    readonly name: string;
  }>`PRAGMA table_info(fork_scheduled_task_runs)`;
  if (!columns.some((column) => column.name === "finished_at")) {
    yield* sql`ALTER TABLE fork_scheduled_task_runs ADD COLUMN finished_at TEXT`;
  }
  yield* sql`
    CREATE INDEX IF NOT EXISTS fork_scheduled_task_runs_task_started_idx
    ON fork_scheduled_task_runs(task_id, started_at)
  `;
});
