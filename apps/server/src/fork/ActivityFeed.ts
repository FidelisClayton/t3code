import {
  ForkActivityFeedError,
  type ForkActivityFeedInput,
  type ForkActivityFeedResult,
} from "@t3tools/contracts/forkOrchestrationV2";
import { ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";

const TOOL_TYPES = ["command_execution", "file_change", "dynamic_tool", "subagent"];
const SUMMARY_MAX = 200;

interface Row {
  readonly turn_item_id: string;
  readonly thread_id: string;
  readonly title: string;
  readonly project_id: string;
  readonly type: string;
  readonly status: string;
  readonly updated_at: string;
  readonly tool_name: string | null;
  readonly arg: string | null;
  readonly additions: number | null;
  readonly deletions: number | null;
  readonly duration_ms: number | null;
  readonly failure_tail: string | null;
}

const cap = (line: string) =>
  line.length > SUMMARY_MAX ? `${line.slice(0, SUMMARY_MAX - 1)}…` : line;

const oneLine = (text: string | null) =>
  cap(
    (text ?? "")
      .split("\n")
      .find((part) => part.trim() !== "")
      ?.trim() ?? "",
  );

/** Errors land on the last non-empty line of the output. */
const lastLine = (text: string | null) =>
  cap(
    (text ?? "")
      .split("\n")
      .findLast((part) => part.trim() !== "")
      ?.trim() ?? "",
  );

export class ActivityFeed extends Context.Service<
  ActivityFeed,
  {
    readonly list: (
      input: ForkActivityFeedInput,
    ) => Effect.Effect<ForkActivityFeedResult, ForkActivityFeedError>;
  }
>()("t3/fork/ActivityFeed") {}

const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const list = Effect.fn("ActivityFeed.list")(function* (input: ForkActivityFeedInput) {
    const requested = input.kinds?.filter((kind) => TOOL_TYPES.includes(kind)) ?? TOOL_TYPES;
    const types = requested.length > 0 ? requested : TOOL_TYPES;
    const project = input.projectId ? sql`AND t.project_id = ${input.projectId}` : sql``;
    const before = input.before
      ? sql`AND (i.updated_at, i.turn_item_id) < (${input.before.updatedAt}, ${input.before.id})`
      : sql``;
    // The argument is cut in SQL so a large command or prompt never leaves the database.
    const rows = yield* sql<Row>`
      SELECT
        i.turn_item_id, i.thread_id, t.title, t.project_id, i.type, i.status, i.updated_at,
        json_extract(i.payload_json, '$.toolName') AS tool_name,
        substr(
          COALESCE(
            json_extract(i.payload_json, '$.fileName'),
            json_extract(i.payload_json, '$.input.file_path'),
            json_extract(i.payload_json, '$.input.path'),
            json_extract(i.payload_json, '$.input.pattern'),
            json_extract(i.payload_json, '$.input.query'),
            json_extract(i.payload_json, '$.input.command'),
            json_extract(i.payload_json, '$.input.url'),
            json_extract(i.payload_json, '$.input.notebook_path'),
            CASE WHEN json_type(i.payload_json, '$.input') = 'text'
              THEN json_extract(i.payload_json, '$.input') END,
            json_extract(i.payload_json, '$.prompt')
          ),
          1, 600
        ) AS arg,
        json_extract(i.payload_json, '$.additions') AS additions,
        json_extract(i.payload_json, '$.deletions') AS deletions,
        CASE WHEN json_extract(i.payload_json, '$.startedAt') IS NOT NULL
              AND json_extract(i.payload_json, '$.completedAt') IS NOT NULL
          THEN MAX(0, CAST(ROUND((
            julianday(json_extract(i.payload_json, '$.completedAt'))
            - julianday(json_extract(i.payload_json, '$.startedAt'))
          ) * 86400000) AS INTEGER)) END AS duration_ms,
        CASE WHEN i.status = 'failed'
              OR COALESCE(json_extract(i.payload_json, '$.exitCode'), 0) != 0
              OR json_extract(i.payload_json, '$.outputIndicatesFailure') = 1
          THEN substr(
            CASE
              WHEN i.type = 'subagent' THEN json_extract(i.payload_json, '$.result')
              WHEN json_type(i.payload_json, '$.output') = 'text'
                THEN json_extract(i.payload_json, '$.output')
            END,
            -600
          ) END AS failure_tail
      FROM orchestration_v2_projection_turn_items i
      JOIN orchestration_v2_projection_threads t ON t.thread_id = i.thread_id
      WHERE i.type IN ${sql.in(types)}
        AND t.deleted_at IS NULL
        -- The server marks the workspace setup step only by this exact command input.
        AND NOT (i.type = 'command_execution'
          AND json_extract(i.payload_json, '$.input') = 'Preparing workspace')
        ${project}
        ${before}
      ORDER BY i.updated_at DESC, i.turn_item_id DESC
      LIMIT ${input.limit + 1}
    `.pipe(Effect.mapError((cause) => new ForkActivityFeedError({ message: String(cause) })));

    const page = rows.slice(0, input.limit);
    const last = page.at(-1);
    const result: ForkActivityFeedResult = {
      items: page.map((row) => {
        const summary = oneLine(row.arg);
        const failure = lastLine(row.failure_tail);
        return {
          id: row.turn_item_id,
          threadId: ThreadId.make(row.thread_id),
          threadTitle: row.title,
          projectId: ProjectId.make(row.project_id),
          type: row.type,
          ...(row.tool_name ? { toolName: row.tool_name } : {}),
          status: row.status,
          updatedAt: row.updated_at,
          summary,
          ...(row.additions === null ? {} : { additions: row.additions }),
          ...(row.deletions === null ? {} : { deletions: row.deletions }),
          ...(row.duration_ms === null ? {} : { durationMs: row.duration_ms }),
          ...(failure === "" ? {} : { failure }),
        };
      }),
      ...(rows.length > input.limit && last
        ? { next: { updatedAt: last.updated_at, id: last.turn_item_id } }
        : {}),
    };
    return result;
  });

  return ActivityFeed.of({ list });
});

export const layer = Layer.effect(ActivityFeed, make);
