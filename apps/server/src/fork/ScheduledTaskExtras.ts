import {
  ForkScheduledTaskExtrasError,
  type ForkScheduledTaskRunsInput,
  type ForkScheduledTaskRunsResult,
  type ForkScheduledTaskSkipNextInput,
  type ForkScheduledTaskSkipNextResult,
} from "@t3tools/contracts/forkOrchestrationV2";
import { ScheduledTask } from "@t3tools/contracts/scheduledTask";
import { ThreadId } from "@t3tools/contracts/baseSchemas";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";

import { nextScheduledRunAt } from "../scheduledTasks/Schedule.ts";

/** Rows kept per task; older ones are deleted on each insert. */
const RUNS_KEPT_PER_TASK = 50;

const decodeSchedule = Schema.decodeUnknownEffect(
  Schema.fromJsonString(ScheduledTask.fields.schedule),
);

const isExtrasError = Schema.is(ForkScheduledTaskExtrasError);

const fail = (message: string) => new ForkScheduledTaskExtrasError({ message });

// The scheduler's own change signal, handed over by ScheduledTaskService when it is built.
let notifyChanged: Effect.Effect<void> = Effect.void;
export const registerChangeNotifier = (notify: Effect.Effect<void>) => {
  notifyChanged = notify;
};

/** Run history is best effort: a failed write never fails the run it describes. */
export const recordRunStart = Effect.fn("ScheduledTaskExtras.recordRunStart")(
  function* (
    sql: SqlClient.SqlClient,
    run: {
      readonly taskId: string;
      readonly startedAt: string;
      readonly threadId: string | null;
      readonly outcome: string;
      readonly error: string | null;
    },
  ) {
    yield* sql`
      INSERT INTO fork_scheduled_task_runs (task_id, started_at, thread_id, outcome, error)
      VALUES (${run.taskId}, ${run.startedAt}, ${run.threadId}, ${run.outcome}, ${run.error})
    `;
    yield* sql`
      DELETE FROM fork_scheduled_task_runs
      WHERE task_id = ${run.taskId} AND id NOT IN (
        SELECT id FROM fork_scheduled_task_runs WHERE task_id = ${run.taskId}
        ORDER BY started_at DESC, id DESC LIMIT ${RUNS_KEPT_PER_TASK}
      )
    `;
  },
  (effect) => Effect.ignore(effect),
);

/** The moment a run's turn ended, whatever its outcome. */
export const recordRunFinish = Effect.fn("ScheduledTaskExtras.recordRunFinish")(
  function* (
    sql: SqlClient.SqlClient,
    run: { readonly taskId: string; readonly startedAt: string },
  ) {
    yield* sql`
    UPDATE fork_scheduled_task_runs SET finished_at = ${DateTime.formatIso(DateTime.nowUnsafe())}
    WHERE task_id = ${run.taskId} AND started_at = ${run.startedAt} AND finished_at IS NULL
  `;
  },
  (effect) => Effect.ignore(effect),
);

/** A run the thread's turn later reported as failed. */
export const recordRunFailure = Effect.fn("ScheduledTaskExtras.recordRunFailure")(
  function* (
    sql: SqlClient.SqlClient,
    run: { readonly taskId: string; readonly startedAt: string; readonly error: string },
  ) {
    yield* sql`
    UPDATE fork_scheduled_task_runs
    SET outcome = 'failed', error = ${run.error},
      finished_at = COALESCE(finished_at, ${DateTime.formatIso(DateTime.nowUnsafe())})
    WHERE task_id = ${run.taskId} AND started_at = ${run.startedAt}
  `;
  },
  (effect) => Effect.ignore(effect),
);

export class ScheduledTaskExtras extends Context.Service<
  ScheduledTaskExtras,
  {
    readonly skipNext: (
      input: ForkScheduledTaskSkipNextInput,
    ) => Effect.Effect<ForkScheduledTaskSkipNextResult, ForkScheduledTaskExtrasError>;
    readonly runs: (
      input: ForkScheduledTaskRunsInput,
    ) => Effect.Effect<ForkScheduledTaskRunsResult, ForkScheduledTaskExtrasError>;
  }
>()("t3/fork/ScheduledTaskExtras") {}

const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const skipNext = Effect.fn("ScheduledTaskExtras.skipNext")(
    function* (input: ForkScheduledTaskSkipNextInput) {
      const [row] = yield* sql<{
        readonly schedule_json: string;
        readonly enabled: number;
        readonly next_run_at: string | null;
      }>`SELECT schedule_json, enabled, next_run_at FROM scheduled_tasks WHERE task_id = ${input.taskId}`;
      if (row === undefined) return yield* fail("Agendamento não encontrado.");
      const schedule = yield* decodeSchedule(row.schedule_json);
      if (schedule.type === "once" || schedule.type === "webhook") {
        return yield* fail("Só dá para pular a próxima execução de um agendamento recorrente.");
      }
      const due = row.next_run_at === null ? Option.none() : DateTime.make(row.next_run_at);
      if (row.enabled === 0 || Option.isNone(due)) {
        return yield* fail("O agendamento está pausado e não tem próxima execução.");
      }
      const next = nextScheduledRunAt(schedule, due.value, due.value);
      if (next === null) return yield* fail("Não há outra execução depois da próxima.");
      const nextRunAt = DateTime.formatIso(DateTime.toUtc(next));
      const updated = yield* sql`
      UPDATE scheduled_tasks
      SET next_run_at = ${nextRunAt}, updated_at = ${DateTime.formatIso(DateTime.nowUnsafe())}
      WHERE task_id = ${input.taskId} AND next_run_at = ${row.next_run_at}
      RETURNING task_id
    `;
      if (updated.length === 0) {
        return yield* fail("O agendamento mudou enquanto era pulado. Tente de novo.");
      }
      yield* notifyChanged;
      return { nextRunAt };
    },
    Effect.mapError((cause) =>
      isExtrasError(cause) ? cause : fail("Não foi possível pular a próxima execução."),
    ),
  );

  const runs = Effect.fn("ScheduledTaskExtras.runs")(function* (input: ForkScheduledTaskRunsInput) {
    const rows = yield* sql<{
      readonly started_at: string;
      readonly thread_id: string | null;
      readonly outcome: string;
      readonly error: string | null;
      readonly finished_at: string | null;
    }>`
      SELECT started_at, thread_id, outcome, error, finished_at FROM fork_scheduled_task_runs
      WHERE task_id = ${input.taskId}
      ORDER BY started_at DESC, id DESC
      LIMIT ${input.limit}
    `.pipe(Effect.mapError(() => fail("Não foi possível ler o histórico de execuções.")));
    return {
      runs: rows.map((row) => ({
        startedAt: row.started_at,
        outcome: row.outcome,
        ...(row.thread_id === null ? {} : { threadId: ThreadId.make(row.thread_id) }),
        ...(row.error === null ? {} : { error: row.error }),
        ...(row.finished_at === null ? {} : { finishedAt: row.finished_at }),
      })),
    };
  });

  return ScheduledTaskExtras.of({ skipNext, runs });
});

export const layer = Layer.effect(ScheduledTaskExtras, make);
