import {
  ForkSettingsHistoryError,
  type ForkSettingsChangesInput,
  type ForkSettingsChangesResult,
} from "@t3tools/contracts/forkOrchestrationV2";
import { type AuthClientMetadata } from "@t3tools/contracts/auth";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";

const MAX_ROWS = 500;
// A value this large (provider instances, MCP servers) would bloat the table; the key is still logged.
const MAX_VALUE_CHARS = 4_000;

interface Row {
  readonly at: string;
  readonly session_id: string | null;
  readonly subject: string | null;
  readonly key: string;
  readonly old_json: string | null;
  readonly new_json: string | null;
}

export interface SettingsChangeRecord {
  readonly patch: object;
  /** The settings after the write, already through `redactServerSettingsForClient`. */
  readonly redacted: Readonly<Record<string, unknown>>;
  /** `subject` is the client's device label, the name Configurações → Dispositivos shows. */
  readonly session: { readonly sessionId: string; readonly subject?: string | undefined };
}

export class SettingsHistory extends Context.Service<
  SettingsHistory,
  {
    readonly list: (
      input: ForkSettingsChangesInput,
    ) => Effect.Effect<ForkSettingsChangesResult, ForkSettingsHistoryError>;
    /** Never fails: a logging problem must not fail the settings write. */
    readonly record: (change: SettingsChangeRecord) => Effect.Effect<void>;
  }
>()("t3/fork/SettingsHistory") {}

/** Mirrors Maestro's `sessionTitle`: the client's own label, else "Chrome em macOS", else its device type. */
export const clientLabel = (client: AuthClientMetadata) => {
  if (client.label) return client.label;
  const parts = [client.browser, client.os].filter(Boolean);
  return parts.length > 0 ? parts.join(" em ") : client.deviceType;
};

const valueJson = (value: unknown) => {
  const json = JSON.stringify(value ?? null);
  return json.length > MAX_VALUE_CHARS ? null : json;
};

const parse = (json: string | null) => (json === null ? null : (JSON.parse(json) as unknown));

const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const list = Effect.fn("SettingsHistory.list")(
    function* (input: ForkSettingsChangesInput) {
      const rows = yield* sql<Row>`
        SELECT at, session_id, subject, key, old_json, new_json
        FROM fork_settings_changes
        ORDER BY id DESC
        LIMIT ${input.limit}
      `;
      return {
        changes: rows.map((row) => ({
          at: row.at,
          ...(row.session_id === null ? {} : { sessionId: row.session_id }),
          ...(row.subject === null ? {} : { subject: row.subject }),
          key: row.key,
          oldValue: parse(row.old_json),
          newValue: parse(row.new_json),
        })),
      };
    },
    Effect.mapError((cause) => new ForkSettingsHistoryError({ message: String(cause) })),
  );

  const record = Effect.fn("SettingsHistory.record")(
    function* ({ patch, redacted, session }: SettingsChangeRecord) {
      const keys = Object.keys(patch);
      if (keys.length === 0) return;
      const at = DateTime.formatIso(yield* DateTime.now);
      yield* sql.withTransaction(
        Effect.gen(function* () {
          for (const key of keys) {
            yield* sql`
              INSERT INTO fork_settings_changes (at, session_id, subject, key, old_json, new_json)
              VALUES (${at}, ${session.sessionId}, ${session.subject ?? null}, ${key}, NULL,
                ${valueJson(redacted[key])})
            `;
          }
          yield* sql`
            DELETE FROM fork_settings_changes
            WHERE id <= (SELECT id FROM fork_settings_changes ORDER BY id DESC LIMIT 1 OFFSET ${MAX_ROWS})
          `;
        }),
      );
    },
    Effect.catchCause((cause) => Effect.logWarning("settings history write failed", cause)),
  );

  return SettingsHistory.of({ list, record });
});

export const layer = Layer.effect(SettingsHistory, make);
