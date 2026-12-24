import {
  isProviderNativeSubagentThread,
  type OrchestrationV2ThreadShell,
} from "@t3tools/contracts/orchestrationV2";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import type * as SqlError from "effect/sql/SqlError";

import type { makeBudget } from "./budget.ts";
import { agentFingerprint, tarefaFingerprint } from "./contract.ts";
import type { HaikuRunner } from "./haiku.ts";
import {
  agentLinePrompt,
  partSummaryPrompt,
  requestContextPrompt,
  tarefaLinePrompt,
} from "./prompts.ts";
import { tarefaState } from "./status.ts";
import type { Store } from "./store.ts";
import type { ShellChange, ThreadText } from "./t3Client.ts";

const SECOND = 1_000;
const MINUTE = 60_000;
const FIRST_LINE_DELAY = 30 * SECOND;
const RESUMMARIZE_EVERY = 3 * MINUTE;
const TAREFA_DEBOUNCE = 90 * SECOND;
const BACKFILL_WINDOW = 12 * 60 * MINUTE;
/** Retry wait after the budget refuses a call. */
const REFUSED_RETRY = MINUTE;

/** Lower runs first (KTD5): request contexts, finished parts, recap, running agents' lines, tarefa lines. */
export const PRIORITY = { request: 0, part: 1, recap: 2, agent: 3, tarefa: 4 } as const;

export interface Job {
  readonly key: string;
  readonly priority: number;
  readonly dueAt: number;
  /** Returns the time to try again, or nothing when the job is finished. */
  readonly run: Effect.Effect<number | void, SqlError.SqlError>;
}

/** One job per key. A shortcut: the loop checks the queue every second, which is fine for one user. */
export const makeQueue = () => {
  const jobs = new Map<string, Job>();
  const add = (job: Job, mode: "earliest" | "latest" = "earliest") => {
    const old = jobs.get(job.key);
    const dueAt = old && mode === "earliest" ? Math.min(old.dueAt, job.dueAt) : job.dueAt;
    jobs.set(job.key, { ...job, dueAt });
  };
  return {
    add,
    drop: (key: string) => void jobs.delete(key),
    list: (): ReadonlyArray<Job> => [...jobs.values()],
    /** Runs every due job once, most urgent first. */
    runDue: Effect.gen(function* () {
      const tried = new Set<string>();
      for (;;) {
        const now = yield* Clock.currentTimeMillis;
        const next = [...jobs.values()]
          .filter((j) => j.dueAt <= now && !tried.has(j.key))
          .toSorted((a, b) => a.priority - b.priority || a.dueAt - b.dueAt)[0];
        if (!next) return;
        tried.add(next.key);
        jobs.delete(next.key);
        const retryAt = yield* next.run.pipe(
          Effect.catchCause((cause) =>
            Effect.logWarning(`job ${next.key} failed: ${String(cause)}`).pipe(
              Effect.as(undefined),
            ),
          ),
        );
        if (retryAt !== undefined) add({ ...next, dueAt: retryAt });
      }
    }),
  };
};
export type Queue = ReturnType<typeof makeQueue>;

/** The wire thread shell, as the shell stream delivers it. */
export type PipelineShell = OrchestrationV2ThreadShell;

type Budget = Effect.Success<ReturnType<typeof makeBudget>>;

export const makePipeline = Effect.fn("makePipeline")(function* (options: {
  readonly store: Store;
  readonly budget: Budget;
  readonly haiku: HaikuRunner;
  readonly shells: () => ReadonlyMap<string, PipelineShell>;
  readonly tarefaName: (projectId: string) => string;
  readonly readThread: (
    threadId: string,
    requestId: string | null,
  ) => Effect.Effect<ThreadText | null>;
}) {
  const { store, budget, haiku } = options;
  const queue = makeQueue();
  // A request that already has a verdict is never asked again, also after a restart.
  const requested = new Set((yield* store.snapshot).verdicts.map((v) => v.requestId));
  const runStartedAt = new Map<string, number>();
  const lastLineAt = new Map<string, number>();
  const lastMessage = new Map<string, string>();
  const turnEnded = new Set<string>();
  // Requests already shown as "failed": a retry must not demote them to "not-urgent".
  const refusedRequests = new Set<string>();

  const retryAfter = (result: { status: string; resetAt?: number }, now: number) =>
    result.status === "rate-limited" && result.resetAt ? result.resetAt : now + REFUSED_RETRY;

  const scheduleTarefa = (projectId: string, dueAt: number, mode: "earliest" | "latest") =>
    queue.add(
      { key: `tarefa:${projectId}`, priority: PRIORITY.tarefa, dueAt, run: tarefaJob(projectId) },
      mode,
    );

  const agentJob = Effect.fn("pipeline.agentJob")(function* (threadId: string) {
    const shell = options.shells().get(threadId);
    // A waiting agent gets no line: its request context says what it was doing.
    if (!shell || shell.pendingRuntimeRequest) return;
    const turnEnd = turnEnded.has(threadId);
    if (!turnEnd && !shell.activeRunId) return;
    const fingerprint = agentFingerprint(shell);
    const text = yield* options.readThread(threadId, null);
    if (!text?.lastAssistantMessage || text.lastAssistantMessage === lastMessage.get(threadId)) {
      turnEnded.delete(threadId);
      return;
    }
    const { prompt, schema } = agentLinePrompt({
      threadTitle: shell.title,
      tarefaName: options.tarefaName(shell.projectId),
      status: shell.status,
      planStep: shell.planProgress?.current ?? null,
      lastAssistantMessage: text.lastAssistantMessage,
    });
    const result = yield* budget.run("agent", haiku.run(prompt, schema));
    const now = yield* Clock.currentTimeMillis;
    if (result.status === "refused" || result.status === "rate-limited")
      return retryAfter(result, now);
    turnEnded.delete(threadId);
    const line = result.status === "ok" ? (result.value as { line?: unknown }).line : undefined;
    if (typeof line !== "string") return;
    yield* store.upsertSummary({
      scope: "agent",
      id: threadId,
      threadId,
      text: line,
      fingerprint,
      updatedAt: now,
    });
    lastLineAt.set(threadId, now);
    lastMessage.set(threadId, text.lastAssistantMessage);
    scheduleTarefa(shell.projectId, now + TAREFA_DEBOUNCE, "latest");
  });

  const partJob = Effect.fn("pipeline.partJob")(function* (threadId: string, fingerprint: string) {
    const shell = options.shells().get(threadId);
    if (!shell) return;
    const text = yield* options.readThread(threadId, null);
    if (!text?.lastAssistantMessage) return;
    const { prompt, schema } = partSummaryPrompt({
      threadTitle: shell.title,
      status: shell.status,
      lastAssistantMessage: text.lastAssistantMessage,
    });
    const result = yield* budget.run("part", haiku.run(prompt, schema));
    const now = yield* Clock.currentTimeMillis;
    if (result.status === "refused" || result.status === "rate-limited")
      return retryAfter(result, now);
    const summary =
      result.status === "ok" ? (result.value as { summary?: unknown }).summary : undefined;
    if (typeof summary !== "string") return;
    yield* store.upsertSummary({
      scope: "part",
      id: threadId,
      threadId,
      text: summary,
      fingerprint,
      updatedAt: now,
    });
  });

  const requestJob = Effect.fn("pipeline.requestJob")(function* (
    threadId: string,
    requestId: string,
  ) {
    const shell = options.shells().get(threadId);
    if (!shell || shell.pendingRuntimeRequest?.id !== requestId) return;
    const failed = store.upsertVerdict({
      requestId,
      threadId,
      verdict: "failed",
      updatedAt: yield* Clock.currentTimeMillis,
    });
    const text = yield* options.readThread(threadId, requestId);
    // Fail open: a request that cannot be judged is shown, never held.
    if (!text) return yield* failed;
    const { prompt, schema } = requestContextPrompt({
      threadTitle: shell.title,
      tarefaName: options.tarefaName(shell.projectId),
      status: shell.status,
      planStep: shell.planProgress?.current ?? null,
      lastAssistantMessage: text.lastAssistantMessage,
      requestKind: text.requestKind,
      detail: text.requestDetail,
    });
    const result = yield* budget.run("request", haiku.run(prompt, schema));
    const now = yield* Clock.currentTimeMillis;
    // A refusal is final for now: show the request. A rate limit shows in health, so focus fails open.
    if (result.status === "refused") {
      refusedRequests.add(requestId);
      yield* failed;
    }
    if (result.status === "refused" || result.status === "rate-limited")
      return retryAfter(result, now);
    const value =
      result.status === "ok"
        ? (result.value as { context?: unknown; urgent?: unknown })
        : undefined;
    if (typeof value?.context !== "string" || typeof value.urgent !== "boolean")
      return yield* failed;
    yield* store.upsertSummary({
      scope: "request",
      id: requestId,
      threadId,
      text: value.context,
      fingerprint: requestId,
      updatedAt: now,
    });
    if (!value.urgent && refusedRequests.has(requestId)) return;
    yield* store.upsertVerdict({
      requestId,
      threadId,
      verdict: value.urgent ? "urgent" : "not-urgent",
      updatedAt: now,
    });
  });

  const tarefaJob = Effect.fn("pipeline.tarefaJob")(function* (projectId: string) {
    const now = yield* Clock.currentTimeMillis;
    const { members, statuses, status } = tarefaState(options.shells().values(), projectId, now);
    if (members.length === 0) return;
    const fingerprint = tarefaFingerprint(status, statuses);
    const { prompt, schema } = tarefaLinePrompt({
      tarefaName: options.tarefaName(projectId),
      status,
      agents: members,
    });
    const result = yield* budget.run("tarefa", haiku.run(prompt, schema));
    if (result.status === "refused" || result.status === "rate-limited")
      return retryAfter(result, now);
    const line = result.status === "ok" ? (result.value as { line?: unknown }).line : undefined;
    if (typeof line !== "string") return;
    yield* store.upsertSummary({
      scope: "tarefa",
      id: projectId,
      threadId: null,
      text: line,
      fingerprint,
      updatedAt: now,
    });
  });

  const addAgent = (id: string, dueAt: number) =>
    queue.add({ key: `agent:${id}`, priority: PRIORITY.agent, dueAt, run: agentJob(id) });

  const addRequest = (threadId: string, requestId: string) => {
    if (requested.has(requestId)) return;
    requested.add(requestId);
    queue.add({
      key: `request:${requestId}`,
      priority: PRIORITY.request,
      dueAt: 0,
      run: requestJob(threadId, requestId),
    });
  };

  return {
    queue,
    runDue: queue.runDue,
    /** Decides the jobs a shell change calls for (KTD7). */
    onChange: Effect.fn("pipeline.onChange")(function* (change: ShellChange<PipelineShell>) {
      const now = yield* Clock.currentTimeMillis;
      if (change.kind === "removed") {
        queue.drop(`agent:${change.threadId}`);
        queue.drop(`part:${change.threadId}`);
        for (const map of [runStartedAt, lastLineAt, lastMessage]) map.delete(change.threadId);
        turnEnded.delete(change.threadId);
        return;
      }
      const { thread, prev, live } = change;
      const pending = thread.pendingRuntimeRequest;
      if (pending && pending.id !== prev?.pendingRuntimeRequest?.id)
        addRequest(thread.id, pending.id);
      if (!live) {
        // A snapshot after a restart: only what is still going on (KTD5).
        if (
          thread.activeRunId &&
          !pending &&
          now - (lastLineAt.get(thread.id) ?? -Infinity) >= RESUMMARIZE_EVERY
        ) {
          runStartedAt.set(thread.id, now);
          addAgent(thread.id, now);
        }
        if (now - thread.updatedAt.epochMilliseconds <= BACKFILL_WINDOW)
          scheduleTarefa(thread.projectId, now, "earliest");
        return;
      }
      if (thread.activeRunId && thread.activeRunId !== prev?.activeRunId) {
        runStartedAt.set(thread.id, now);
        addAgent(thread.id, now + FIRST_LINE_DELAY);
      } else if (
        thread.activeRunId &&
        !pending &&
        thread.updatedAt.epochMilliseconds !== prev?.updatedAt.epochMilliseconds
      ) {
        const last = lastLineAt.get(thread.id);
        addAgent(
          thread.id,
          Math.max(
            now,
            last === undefined ? 0 : last + RESUMMARIZE_EVERY,
            (runStartedAt.get(thread.id) ?? now) + FIRST_LINE_DELAY,
          ),
        );
      }
      if (prev?.activeRunId && thread.activeRunId !== prev.activeRunId) {
        // The browser shows an agent line only while the agent works, so an ended run updates the tarefa line.
        if (thread.activeRunId) {
          turnEnded.add(thread.id);
          addAgent(thread.id, now);
        } else {
          scheduleTarefa(thread.projectId, now + TAREFA_DEBOUNCE, "latest");
          if (
            thread.lineage.relationshipToParent === "subagent" &&
            !isProviderNativeSubagentThread(thread)
          )
            queue.add({
              key: `part:${thread.id}`,
              priority: PRIORITY.part,
              dueAt: now,
              run: partJob(thread.id, `${prev.activeRunId}:${thread.status}`),
            });
        }
      }
    }),
  };
});
