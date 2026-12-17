import { assert, it } from "@effect/vitest";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";

import { runMigrations } from "../persistence/Migrations.ts";
import * as SettingsHistory from "./SettingsHistory.ts";

const sqlite = NodeSqliteClient.layer({ filename: ":memory:" });
const layer = it.layer(Layer.mergeAll(sqlite, SettingsHistory.layer.pipe(Layer.provide(sqlite))));

const session = { sessionId: "s1", subject: "Chrome" };

layer("SettingsHistory", (it) => {
  it.effect("logs the patch keys with redacted values, newest first, capped at 500", () =>
    Effect.gen(function* () {
      yield* runMigrations();
      const history = yield* SettingsHistory.SettingsHistory;
      yield* history.record({
        patch: { theme: "dark", apiKey: "sk-secret" },
        redacted: { theme: "dark", apiKey: { value: "", redacted: true }, other: 1 },
        session,
      });
      const first = yield* history.list({ limit: 10 });
      assert.deepEqual(first.changes.map((change) => change.key).toSorted(), ["apiKey", "theme"]);
      assert.notInclude(JSON.stringify(first), "sk-secret");
      assert.strictEqual(first.changes[0]?.subject, "Chrome");

      for (let index = 0; index < 510; index++) {
        yield* history.record({ patch: { n: index }, redacted: { n: index }, session });
      }
      const all = yield* history.list({ limit: 200 });
      assert.strictEqual(all.changes[0]?.newValue, 509);
      const sql = yield* SqlClient.SqlClient;
      const [total] = yield* sql<{ n: number }>`SELECT count(*) AS n FROM fork_settings_changes`;
      assert.strictEqual(total?.n, 500);
    }),
  );

  it.effect("swallows a write failure", () =>
    Effect.gen(function* () {
      const history = yield* SettingsHistory.SettingsHistory;
      yield* history.record({ patch: { a: 1 }, redacted: { a: () => 1 }, session });
    }),
  );
});
