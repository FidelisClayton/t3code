import * as Effect from "effect/Effect";
import * as Semaphore from "effect/Semaphore";
import * as SqlClient from "effect/sql/SqlClient";

import type { HaikuResult } from "./haiku.ts";

export type CallKind = "request" | "part" | "recap" | "agent" | "tarefa";

const HOUR = 3_600_000;
const TOTAL_PER_HOUR = 60;
/** Agent lines leave the other 20 calls to requests, the recap and tarefa lines. */
const AGENT_PER_HOUR = 40;
/** Past this total only request contexts are admitted, so a pile of lines cannot starve them. */
const OTHER_KINDS_CEILING = 55;
const DEFAULT_PAUSE = 30 * 60_000;

/**
 * Admits Haiku calls: one at a time, 60 per hour, 40 of them agent lines.
 * The hour window lives in SQLite, so a restart keeps the count. The pause is held in memory.
 */
export const makeBudget = Effect.fn("makeBudget")(function* (options: {
  readonly now: () => number;
  /** Shows the pause in health; `null` clears it. */
  readonly setPause: (until: number | null) => Effect.Effect<void>;
}) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql.unsafe(
    `CREATE TABLE IF NOT EXISTS budget (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, at INTEGER NOT NULL)`,
  );
  const gate = yield* Semaphore.make(1);
  let pausedUntil = 0;

  const admit = Effect.fn("budget.admit")(function* (kind: CallKind) {
    const now = options.now();
    if (pausedUntil > 0 && now >= pausedUntil) {
      pausedUntil = 0;
      yield* options.setPause(null);
    }
    if (now < pausedUntil) return false;
    yield* sql`DELETE FROM budget WHERE at <= ${now - HOUR}`;
    const rows = yield* sql<{
      kind: string;
      n: number;
    }>`SELECT kind, COUNT(*) AS n FROM budget GROUP BY kind`;
    const total = rows.reduce((sum, row) => sum + row.n, 0);
    const agents = rows.find((row) => row.kind === "agent")?.n ?? 0;
    if (
      total >= TOTAL_PER_HOUR ||
      (kind !== "request" && total >= OTHER_KINDS_CEILING) ||
      (kind === "agent" && agents >= AGENT_PER_HOUR)
    )
      return false;
    yield* sql`INSERT INTO budget (kind, at) VALUES (${kind}, ${now})`;
    return true;
  });

  return {
    /** Runs `call` when the budget allows it. A rate-limited result pauses further calls. */
    run: (kind: CallKind, call: Effect.Effect<HaikuResult>) =>
      gate.withPermits(1)(
        Effect.gen(function* () {
          if (!(yield* admit(kind))) return { status: "refused" } as const;
          const result = yield* call;
          if (result.status === "rate-limited") {
            pausedUntil = result.resetAt ?? options.now() + DEFAULT_PAUSE;
            yield* options.setPause(pausedUntil);
          }
          return result;
        }),
      ),
  };
});
