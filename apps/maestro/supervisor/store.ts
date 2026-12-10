import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import type {
  Focus,
  Health,
  Recap,
  StreamDelta,
  StreamSnapshot,
  Summary,
  Transition,
  Verdict,
} from "./contract.ts";

const MINUTE = 60_000;
/** The snapshot carries the recent log only; the browser filters it per tarefa. */
const SNAPSHOT_TRANSITIONS = 500;

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS summaries (
    scope TEXT NOT NULL, id TEXT NOT NULL, thread_id TEXT, text TEXT NOT NULL,
    fingerprint TEXT NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (scope, id))`,
  `CREATE TABLE IF NOT EXISTS verdicts (
    request_id TEXT PRIMARY KEY, thread_id TEXT NOT NULL, verdict TEXT NOT NULL, updated_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS transitions (
    id INTEGER PRIMARY KEY AUTOINCREMENT, thread_id TEXT NOT NULL, tarefa_id TEXT NOT NULL,
    at INTEGER NOT NULL, kind TEXT NOT NULL, request_id TEXT)`,
  `CREATE INDEX IF NOT EXISTS transitions_thread ON transitions (thread_id)`,
  `CREATE TABLE IF NOT EXISTS recaps (
    id INTEGER PRIMARY KEY AUTOINCREMENT, left_at INTEGER NOT NULL, returned_at INTEGER NOT NULL,
    text TEXT NOT NULL, hole INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS focus_blocks (
    id INTEGER PRIMARY KEY AUTOINCREMENT, started_at INTEGER NOT NULL, ends_at INTEGER NOT NULL, ended_at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS presence (id INTEGER PRIMARY KEY CHECK (id = 1), last_heartbeat INTEGER NOT NULL)`,
];

interface SummaryRow {
  scope: Summary["scope"];
  id: string;
  thread_id: string | null;
  text: string;
  fingerprint: string;
  updated_at: number;
}
interface VerdictRow {
  request_id: string;
  thread_id: string;
  verdict: Verdict["verdict"];
  updated_at: number;
}
interface TransitionRow {
  id: number;
  thread_id: string;
  tarefa_id: string;
  at: number;
  kind: Transition["kind"];
  request_id: string | null;
}
interface RecapRow {
  id: number;
  left_at: number;
  returned_at: number;
  text: string;
  hole: number;
}
interface FocusRow {
  started_at: number;
  ends_at: number;
  ended_at: number | null;
}

const toSummary = (r: SummaryRow): Summary => ({
  scope: r.scope,
  id: r.id,
  threadId: r.thread_id,
  text: r.text,
  fingerprint: r.fingerprint,
  updatedAt: r.updated_at,
});
const toVerdict = (r: VerdictRow): Verdict => ({
  requestId: r.request_id,
  threadId: r.thread_id,
  verdict: r.verdict,
  updatedAt: r.updated_at,
});
const toTransition = (r: TransitionRow): Transition => ({
  id: r.id,
  threadId: r.thread_id,
  tarefaId: r.tarefa_id,
  at: r.at,
  kind: r.kind,
  requestId: r.request_id,
});
const toRecap = (r: RecapRow): Recap => ({
  id: r.id,
  leftAt: r.left_at,
  returnedAt: r.returned_at,
  text: r.text,
  hole: r.hole === 1,
});
const toFocus = (r: FocusRow): Focus => ({
  startedAt: r.started_at,
  endsAt: r.ends_at,
  endedAt: r.ended_at,
});

export const makeStore = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  for (const statement of SCHEMA) yield* sql.unsafe(statement);

  const listeners = new Set<(delta: StreamDelta) => void>();
  const emit = (delta: StreamDelta) => Effect.sync(() => listeners.forEach((l) => l(delta)));
  let health: Health = { connection: "desconectado" };

  const latestFocus = sql<FocusRow>`
    SELECT started_at, ends_at, ended_at FROM focus_blocks ORDER BY id DESC LIMIT 1`.pipe(
    Effect.map((rows) => (rows[0] ? toFocus(rows[0]) : null)),
  );

  return {
    /** Listeners see every change after the call; the returned function stops them. */
    subscribe: (listener: (delta: StreamDelta) => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },

    snapshot: Effect.gen(function* () {
      const summaries = yield* sql<SummaryRow>`SELECT * FROM summaries`;
      const verdicts = yield* sql<VerdictRow>`SELECT * FROM verdicts`;
      const transitions = yield* sql<TransitionRow>`
        SELECT * FROM (SELECT * FROM transitions ORDER BY id DESC LIMIT ${SNAPSHOT_TRANSITIONS})
        ORDER BY id`;
      const recaps = yield* sql<RecapRow>`SELECT * FROM recaps ORDER BY id`;
      return {
        summaries: summaries.map(toSummary),
        verdicts: verdicts.map(toVerdict),
        transitions: transitions.map(toTransition),
        recaps: recaps.map(toRecap),
        focus: yield* latestFocus,
        health,
      } satisfies StreamSnapshot;
    }),

    upsertSummary: (row: Summary) =>
      sql`INSERT INTO summaries (scope, id, thread_id, text, fingerprint, updated_at)
        VALUES (${row.scope}, ${row.id}, ${row.threadId}, ${row.text}, ${row.fingerprint}, ${row.updatedAt})
        ON CONFLICT (scope, id) DO UPDATE SET thread_id = excluded.thread_id, text = excluded.text,
          fingerprint = excluded.fingerprint, updated_at = excluded.updated_at`.pipe(
        Effect.andThen(emit({ kind: "summary", row })),
      ),

    upsertVerdict: (row: Verdict) =>
      sql`INSERT INTO verdicts (request_id, thread_id, verdict, updated_at)
        VALUES (${row.requestId}, ${row.threadId}, ${row.verdict}, ${row.updatedAt})
        ON CONFLICT (request_id) DO UPDATE SET verdict = excluded.verdict, updated_at = excluded.updated_at`.pipe(
        Effect.andThen(emit({ kind: "verdict", row })),
      ),

    recordTransition: Effect.fn("store.recordTransition")(function* (t: Omit<Transition, "id">) {
      const rows = yield* sql<{ id: number }>`
          INSERT INTO transitions (thread_id, tarefa_id, at, kind, request_id)
          VALUES (${t.threadId}, ${t.tarefaId}, ${t.at}, ${t.kind}, ${t.requestId}) RETURNING id`;
      const row: Transition = { ...t, id: rows[0]!.id };
      yield* emit({ kind: "transition", row });
      return row;
    }),

    /** Drops everything the supervisor holds about a thread that T3 deleted. */
    removeThread: (threadId: string) =>
      sql
        .withTransaction(
          Effect.all([
            sql`DELETE FROM summaries WHERE thread_id = ${threadId}`,
            sql`DELETE FROM verdicts WHERE thread_id = ${threadId}`,
            sql`DELETE FROM transitions WHERE thread_id = ${threadId}`,
          ]),
        )
        .pipe(Effect.andThen(emit({ kind: "removed", threadId }))),

    addRecap: Effect.fn("store.addRecap")(function* (r: Omit<Recap, "id">) {
      const rows = yield* sql<{ id: number }>`
          INSERT INTO recaps (left_at, returned_at, text, hole)
          VALUES (${r.leftAt}, ${r.returnedAt}, ${r.text}, ${r.hole ? 1 : 0}) RETURNING id`;
      const row: Recap = { ...r, id: rows[0]!.id };
      yield* emit({ kind: "recap", row });
      return row;
    }),

    startFocus: Effect.fn("store.startFocus")(function* (minutes: number, now: number) {
      const focus: Focus = { startedAt: now, endsAt: now + minutes * MINUTE, endedAt: null };
      yield* sql`UPDATE focus_blocks SET ended_at = ${now} WHERE ended_at IS NULL`;
      yield* sql`INSERT INTO focus_blocks (started_at, ends_at) VALUES (${focus.startedAt}, ${focus.endsAt})`;
      yield* emit({ kind: "focus", focus });
      return focus;
    }),

    endFocus: Effect.fn("store.endFocus")(function* (now: number) {
      yield* sql`UPDATE focus_blocks SET ended_at = ${now} WHERE ended_at IS NULL`;
      yield* emit({ kind: "focus", focus: yield* latestFocus });
    }),

    heartbeat: (now: number) =>
      sql`INSERT INTO presence (id, last_heartbeat) VALUES (1, ${now})
        ON CONFLICT (id) DO UPDATE SET last_heartbeat = excluded.last_heartbeat`,

    lastHeartbeat: sql<{ last_heartbeat: number }>`SELECT last_heartbeat FROM presence`.pipe(
      Effect.map((rows) => rows[0]?.last_heartbeat ?? null),
    ),

    /** Merges into the current health, so a connection update keeps the pause. */
    setHealth: (next: Partial<Health>) =>
      Effect.suspend(() => {
        health = { ...health, ...next };
        return emit({ kind: "health", health });
      }),

    /** `null` resumes Haiku calls. */
    setHaikuPause: (until: number | null) =>
      Effect.suspend(() => {
        const { haikuPausedUntil: _, ...rest } = health;
        health = until === null ? rest : { ...rest, haikuPausedUntil: until };
        return emit({ kind: "health", health });
      }),
  };
});

export type Store = Effect.Success<typeof makeStore>;
