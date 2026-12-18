// Shared by the supervisor (plain Node) and the browser: no Node or browser imports here.
import * as Schema from "effect/Schema";

const FOCUS_MINUTES = [25, 50, 90] as const;

export const Summary = Schema.Struct({
  scope: Schema.Literals(["agent", "tarefa", "request", "part"]),
  /** Thread id, project id or request id, by scope. */
  id: Schema.String,
  /** The thread the row belongs to, so removing the thread removes the row. Null for a tarefa. */
  threadId: Schema.NullOr(Schema.String),
  text: Schema.String,
  /** The fingerprint of the live state the text was written from. */
  fingerprint: Schema.String,
  updatedAt: Schema.Number,
});
export type Summary = typeof Summary.Type;

export const Verdict = Schema.Struct({
  requestId: Schema.String,
  threadId: Schema.String,
  verdict: Schema.Literals(["urgent", "not-urgent", "failed"]),
  updatedAt: Schema.Number,
});
export type Verdict = typeof Verdict.Type;

export const Transition = Schema.Struct({
  id: Schema.Number,
  threadId: Schema.String,
  tarefaId: Schema.String,
  at: Schema.Number,
  kind: Schema.Literals([
    "run-started",
    "run-completed",
    "run-failed",
    "run-interrupted",
    "request-opened",
    "request-resolved",
    "subagent-created",
  ]),
  requestId: Schema.NullOr(Schema.String),
});
export type Transition = typeof Transition.Type;

export const Recap = Schema.Struct({
  id: Schema.Number,
  leftAt: Schema.Number,
  returnedAt: Schema.Number,
  text: Schema.String,
  /** The supervisor was down for part of the window. */
  hole: Schema.Boolean,
});
export type Recap = typeof Recap.Type;

export const Focus = Schema.Struct({
  startedAt: Schema.Number,
  endsAt: Schema.Number,
  endedAt: Schema.NullOr(Schema.Number),
});
export type Focus = typeof Focus.Type;

export const FocusRequest = Schema.Struct({ minutes: Schema.Literals(FOCUS_MINUTES) });

export const Health = Schema.Struct({
  connection: Schema.Literals(["conectado", "desconectado", "sem acesso"]),
  /** Haiku calls are paused until this time (budget or repeated failures). Absent when running. */
  haikuPausedUntil: Schema.optional(Schema.Number),
});
export type Health = typeof Health.Type;

export const StreamSnapshot = Schema.Struct({
  summaries: Schema.Array(Summary),
  verdicts: Schema.Array(Verdict),
  transitions: Schema.Array(Transition),
  recaps: Schema.Array(Recap),
  focus: Schema.NullOr(Focus),
  health: Health,
});
export type StreamSnapshot = typeof StreamSnapshot.Type;

export const StreamDelta = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("summary"), row: Summary }),
  Schema.Struct({ kind: Schema.Literal("verdict"), row: Verdict }),
  Schema.Struct({ kind: Schema.Literal("transition"), row: Transition }),
  Schema.Struct({ kind: Schema.Literal("recap"), row: Recap }),
  Schema.Struct({ kind: Schema.Literal("focus"), focus: Schema.NullOr(Focus) }),
  Schema.Struct({ kind: Schema.Literal("health"), health: Health }),
  Schema.Struct({ kind: Schema.Literal("removed"), threadId: Schema.String }),
]);
export type StreamDelta = typeof StreamDelta.Type;

interface AgentState {
  readonly activityRunStatus?: string | null | undefined;
  readonly latestRunId: string | null;
  readonly pendingRuntimeRequest: { readonly id: string } | null;
  readonly planProgress?: { readonly current: string | null } | undefined;
}

/** What an agent line was written from. The message text is left out so the line survives streaming. */
export const agentFingerprint = (shell: AgentState): string =>
  JSON.stringify([
    shell.activityRunStatus ?? null,
    shell.latestRunId,
    shell.pendingRuntimeRequest?.id ?? null,
    shell.planProgress?.current ?? null,
  ]);

/** The rollup status plus how many agents sit in each status. */
export const tarefaFingerprint = (status: string, agentStatuses: ReadonlyArray<string>): string => {
  const counts = new Map<string, number>();
  for (const s of agentStatuses) counts.set(s, (counts.get(s) ?? 0) + 1);
  return JSON.stringify([status, [...counts].sort(([a], [b]) => (a < b ? -1 : 1))]);
};
