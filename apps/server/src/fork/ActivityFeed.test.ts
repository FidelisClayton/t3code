import { assert, it } from "@effect/vitest";
import { ProjectId } from "@t3tools/contracts";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";

import { runMigrations } from "../persistence/Migrations.ts";
import * as ActivityFeed from "./ActivityFeed.ts";

const sqlite = NodeSqliteClient.layer({ filename: ":memory:" });
const layer = it.layer(Layer.mergeAll(sqlite, ActivityFeed.layer.pipe(Layer.provide(sqlite))));

layer("ActivityFeed", (it) => {
  it.effect("pages newest first across threads, filters by project and type", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* runMigrations();
      const feed = yield* ActivityFeed.ActivityFeed;
      const thread = (id: string, project: string, deleted: string | null = null) => sql`
        INSERT INTO orchestration_v2_projection_threads (
          thread_id, project_id, title, default_provider, runtime_mode, interaction_mode,
          created_at, updated_at, deleted_at, payload_json
        ) VALUES (${id}, ${project}, ${`Thread ${id}`}, 'codex', 'full-access', 'default',
          '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z', ${deleted}, '{}')
      `;
      const item = (id: string, threadId: string, type: string, at: string, payload: object) => sql`
        INSERT INTO orchestration_v2_projection_turn_items (
          turn_item_id, thread_id, ordinal, type, status, updated_at, payload_json
        ) VALUES (${id}, ${threadId}, 1, ${type}, 'completed', ${at}, ${JSON.stringify(payload)})
      `;
      yield* thread("t1", "p1");
      yield* thread("t2", "p2");
      yield* thread("t3", "p1", "2026-12-02T00:00:00.000Z");
      yield* item("a", "t1", "command_execution", "2026-12-10T10:00:00.000Z", {
        input: `pnpm test\n${"x".repeat(500)}`,
      });
      yield* item("b", "t1", "file_change", "2026-12-10T11:00:00.000Z", { fileName: "src/a.ts" });
      yield* item("c", "t2", "dynamic_tool", "2026-12-10T11:00:00.000Z", {
        toolName: "Grep",
        input: { pattern: "needle" },
        output: "y".repeat(10_000),
      });
      yield* item("d", "t2", "assistant_message", "2026-12-10T12:00:00.000Z", { text: "hi" });
      yield* item("e", "t3", "command_execution", "2026-12-10T13:00:00.000Z", { input: "gone" });

      const first = yield* feed.list({ limit: 2 });
      assert.deepEqual(
        first.items.map((entry) => entry.id),
        ["c", "b"],
      );
      assert.deepEqual(first.items[0]?.toolName, "Grep");
      assert.deepEqual(first.items[0]?.summary, "needle");
      assert.isDefined(first.next);

      const second = yield* feed.list({ limit: 2, ...(first.next ? { before: first.next } : {}) });
      assert.deepEqual(
        second.items.map((entry) => entry.id),
        ["a"],
      );
      assert.isUndefined(second.next);
      assert.isTrue((second.items[0]?.summary.length ?? 0) <= 200);
      assert.strictEqual(second.items[0]?.summary.includes("\n"), false);

      const project = yield* feed.list({ limit: 10, projectId: ProjectId.make("p2") });
      assert.deepEqual(
        project.items.map((entry) => entry.id),
        ["c"],
      );
      const edits = yield* feed.list({ limit: 10, kinds: ["file_change"] });
      assert.deepEqual(
        edits.items.map((entry) => entry.id),
        ["b"],
      );
    }),
  );
});
