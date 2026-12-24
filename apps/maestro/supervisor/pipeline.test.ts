import { assert, it } from "@effect/vitest";
import { presentThreadShell } from "@t3tools/client-runtime/state/models";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import * as Clock from "effect/Clock";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as TestClock from "effect/testing/TestClock";

import { makeBudget } from "./budget.ts";
import { agentFingerprint, tarefaFingerprint } from "./contract.ts";
import type { HaikuResult } from "./haiku.ts";
import { makePipeline, type PipelineShell } from "./pipeline.ts";
import { makeRecap } from "./recap.ts";
import { makeStore } from "./store.ts";
import { resolveThreadStatus } from "../src/state/status.ts";

const MIN = 60_000;
const HOUR = 60 * MIN;

const utc = (ms: number) => DateTime.makeUnsafe(ms);
const shell = (over: Record<string, unknown> = {}) =>
  ({
    id: "t1",
    projectId: "p1",
    title: "Agente",
    status: "idle",
    activeRunId: null,
    latestRunId: null,
    activityRunStatus: null,
    pendingRuntimeRequest: null,
    lineage: { parentThreadId: null, relationshipToParent: null },
    createdAt: utc(0),
    updatedAt: utc(0),
    latestUserMessageAt: null,
    settledOverride: null,
    archivedAt: null,
    deletedAt: null,
    activityRunStartedAt: null,
    latestRunCompletedAt: null,
    settledAt: null,
    snoozedUntil: null,
    pendingBackgroundTasks: [],
    ...over,
  }) as unknown as PipelineShell;
const running = (id: string, run = "r1", updatedAt = 0) =>
  shell({
    id,
    status: "running",
    activeRunId: run,
    latestRunId: run,
    activityRunStatus: "running",
    updatedAt: utc(updatedAt),
  });
const waiting = (id: string, requestId: string) =>
  shell({
    ...running(id),
    pendingRuntimeRequest: { id: requestId, kind: "command_execution_approval", createdAt: utc(0) },
  });

type Kind = "agent" | "tarefa" | "request" | "recap" | "part";
const kindOf = (prompt: string, schema: object): Kind =>
  "context" in (schema as { properties: object }).properties
    ? "request"
    : "summary" in (schema as { properties: object }).properties
      ? "part"
      : "recap" in (schema as { properties: object }).properties
        ? "recap"
        : prompt.includes("Agentes:")
          ? "tarefa"
          : "agent";

const setup = Effect.gen(function* () {
  const clock = yield* Clock.Clock;
  const store = yield* makeStore;
  const budget = yield* makeBudget({
    now: () => clock.currentTimeMillisUnsafe(),
    setPause: store.setHaikuPause,
  });
  const shells = new Map<string, PipelineShell>();
  const texts = new Map<string, string>();
  const calls: Kind[] = [];
  const control = {
    reply: (_kind: Kind): HaikuResult | undefined => undefined,
    onCall: () => {},
  };
  const defaults = (kind: Kind): HaikuResult => ({
    status: "ok",
    value:
      kind === "request"
        ? { context: "contexto", urgent: false }
        : kind === "recap"
          ? { recap: "resumo" }
          : kind === "part"
            ? { summary: "parte" }
            : { line: `linha ${calls.length}` },
  });
  const pipeline = yield* makePipeline({
    store,
    budget,
    haiku: {
      run: (prompt, schema) =>
        Effect.sync(() => {
          const kind = kindOf(prompt, schema);
          calls.push(kind);
          control.onCall();
          return control.reply(kind) ?? defaults(kind);
        }),
    },
    shells: () => shells,
    tarefaName: () => "Tarefa",
    readThread: (id) =>
      Effect.succeed({
        lastAssistantMessage: texts.get(id) ?? "",
        requestKind: "command",
        requestDetail: "detalhe",
      }),
  });
  const feed = (thread: PipelineShell, live = true) => {
    const prev = shells.get(thread.id);
    shells.set(thread.id, thread);
    return pipeline.onChange({ kind: "upserted", thread, prev, live });
  };
  const jobs = () => pipeline.queue.list().map((j) => j.key);
  return { clock, store, budget, shells, texts, calls, control, pipeline, feed, jobs };
});

const withSetup = <A, E>(body: (s: Effect.Success<typeof setup>) => Effect.Effect<A, E>) =>
  Effect.gen(function* () {
    const s = yield* setup;
    return yield* body(s);
  }).pipe(Effect.provide(NodeSqliteClient.layer({ filename: ":memory:" })));

const agentCalls = (s: Effect.Success<typeof setup>) => s.calls.filter((k) => k === "agent").length;
const settle = (s: Effect.Success<typeof setup>, ms: number) =>
  TestClock.adjust(ms).pipe(Effect.andThen(s.pipeline.runDue));
const summaries = (s: Effect.Success<typeof setup>) =>
  s.store.snapshot.pipe(Effect.map((x) => x.summaries));

it.effect("two turn ends within a second keep one agent-line job", () =>
  withSetup((s) =>
    Effect.gen(function* () {
      yield* s.feed(running("t1", "r1"));
      yield* s.feed(shell({ latestRunId: "r1" }));
      yield* s.feed(running("t1", "r2"));
      yield* s.feed(running("t1", "r3"));
      assert.deepStrictEqual(s.jobs(), ["agent:t1", "tarefa:p1"]);
      s.texts.set("t1", "pronto");
      yield* s.pipeline.runDue;
      assert.deepStrictEqual(s.calls, ["agent"]);
    }),
  ),
);

it.effect("a refused request job stores a failed verdict so a focus block shows it", () =>
  withSetup((s) =>
    Effect.gen(function* () {
      for (let i = 0; i < 60; i++)
        yield* s.budget.run("request", Effect.succeed<HaikuResult>({ status: "invalid-output" }));
      yield* s.feed(waiting("t1", "q1"));
      yield* s.pipeline.runDue;
      assert.deepStrictEqual(s.calls, []);
      const snap = yield* s.store.snapshot;
      assert.deepStrictEqual(
        snap.verdicts.map((v) => [v.requestId, v.verdict]),
        [["q1", "failed"]],
      );
    }),
  ),
);

const refusedThenRetry = (urgent: boolean) =>
  withSetup((s) =>
    Effect.gen(function* () {
      for (let i = 0; i < 60; i++)
        yield* s.budget.run("request", Effect.succeed<HaikuResult>({ status: "invalid-output" }));
      yield* s.feed(waiting("t1", "q1"));
      yield* s.pipeline.runDue;
      s.control.reply = () => ({ status: "ok", value: { context: "retry", urgent } });
      yield* settle(s, HOUR);
      const snap = yield* s.store.snapshot;
      assert.deepStrictEqual(s.calls, ["request"]);
      assert.deepStrictEqual(
        snap.summaries.map((x) => [x.scope, x.text]),
        [["request", "retry"]],
      );
      return snap.verdicts.map((v) => [v.requestId, v.verdict]);
    }),
  );

it.effect("a retry after a refusal stores the summary but keeps the failed verdict", () =>
  Effect.gen(function* () {
    assert.deepStrictEqual(yield* refusedThenRetry(false), [["q1", "failed"]]);
  }),
);

it.effect("a retry after a refusal may raise the verdict to urgent", () =>
  Effect.gen(function* () {
    assert.deepStrictEqual(yield* refusedThenRetry(true), [["q1", "urgent"]]);
  }),
);

it.effect("a new run gets its first agent-line job after 30 s of running", () =>
  withSetup((s) =>
    Effect.gen(function* () {
      s.texts.set("t1", "lendo");
      yield* s.feed(shell());
      yield* s.feed(running("t1"));
      yield* settle(s, 29_000);
      assert.deepStrictEqual(s.calls, []);
      yield* settle(s, 1_000);
      assert.deepStrictEqual(s.calls, ["agent"]);
      assert.strictEqual((yield* summaries(s))[0]?.scope, "agent");
    }),
  ),
);

it.effect("a changed message is re-summarized after 3 minutes, not before", () =>
  withSetup((s) =>
    Effect.gen(function* () {
      s.texts.set("t1", "um");
      yield* s.feed(running("t1"));
      yield* settle(s, 30_000);
      assert.strictEqual(agentCalls(s), 1);
      s.texts.set("t1", "dois");
      yield* s.feed(running("t1", "r1", 1));
      yield* settle(s, 3 * MIN - 1_000);
      assert.strictEqual(agentCalls(s), 1);
      yield* settle(s, 1_000);
      assert.strictEqual(agentCalls(s), 2);
      // Nothing new to say: the same message costs no call.
      yield* s.feed(running("t1", "r1", 2));
      yield* settle(s, 3 * MIN);
      assert.strictEqual(agentCalls(s), 2);
    }),
  ),
);

it.effect("a pending request queues a context job ahead of agent lines and no agent job", () =>
  withSetup((s) =>
    Effect.gen(function* () {
      s.texts.set("t1", "um");
      s.texts.set("t2", "dois");
      yield* s.feed(running("t1"));
      yield* s.feed(running("t2"));
      yield* s.feed(waiting("t2", "q1"));
      assert.deepStrictEqual(s.jobs().toSorted(), ["agent:t1", "agent:t2", "request:q1"]);
      yield* settle(s, 30_000);
      assert.deepStrictEqual(s.calls, ["request", "agent"]);
      const rows = yield* summaries(s);
      assert.deepStrictEqual(rows.map((r) => `${r.scope}:${r.id}`).toSorted(), [
        "agent:t1",
        "request:q1",
      ]);
      assert.strictEqual(rows.find((r) => r.scope === "request")?.fingerprint, "q1");
    }),
  ),
);

it.effect("an invalid reply for a request context stores a failed verdict", () =>
  withSetup((s) =>
    Effect.gen(function* () {
      s.control.reply = () => ({ status: "invalid-output" });
      yield* s.feed(shell());
      yield* s.feed(waiting("t1", "q1"));
      yield* s.pipeline.runDue;
      const snap = yield* s.store.snapshot;
      assert.deepStrictEqual(
        snap.verdicts.map((v) => [v.requestId, v.verdict]),
        [["q1", "failed"]],
      );
      assert.deepStrictEqual(snap.summaries, []);
    }),
  ),
);

it.effect("a request reply stores its context and the urgency verdict", () =>
  withSetup((s) =>
    Effect.gen(function* () {
      s.control.reply = () => ({ status: "ok", value: { context: "Prazo hoje", urgent: true } });
      yield* s.feed(waiting("t1", "q1"));
      yield* s.pipeline.runDue;
      const snap = yield* s.store.snapshot;
      assert.strictEqual(snap.verdicts[0]?.verdict, "urgent");
      assert.strictEqual(snap.summaries[0]?.text, "Prazo hoje");
    }),
  ),
);

it.effect(
  "five changing agents use at most 40 calls an hour, and recap and tarefa line still land",
  () =>
    withSetup((s) =>
      Effect.gen(function* () {
        const ids = ["a", "b", "c", "d", "e"];
        for (const id of ids) yield* s.feed(running(id));
        for (let round = 1; round <= 19; round++) {
          for (const id of ids) {
            s.texts.set(id, `mensagem ${round}`);
            yield* s.feed(running(id, "r1", round));
          }
          yield* settle(s, 3 * MIN);
        }
        const recap = makeRecap({
          store: s.store,
          queue: s.pipeline.queue,
          budget: s.budget,
          haiku: { run: () => Effect.succeed({ status: "ok", value: { recap: "resumo" } }) },
          bootedAt: 0,
          describe: (id) => id,
        });
        yield* s.store.heartbeat(0);
        yield* recap.heartbeat(s.clock.currentTimeMillisUnsafe());
        yield* s.store.recordTransition({
          threadId: "a",
          tarefaId: "p1",
          at: 1,
          kind: "run-completed",
          requestId: null,
        });
        yield* s.pipeline.runDue;
        assert.isAtMost(s.calls.filter((k) => k === "agent").length, 40);
        assert.isAtLeast(s.calls.filter((k) => k === "agent").length, 40);
        const snap = yield* s.store.snapshot;
        assert.isTrue(snap.summaries.some((r) => r.scope === "tarefa"));
        assert.strictEqual(snap.recaps.length, 1);
      }),
    ),
);

it.effect("the stored fingerprint is the shell's at projection read time", () =>
  withSetup((s) =>
    Effect.gen(function* () {
      const before = running("t1");
      s.texts.set("t1", "um");
      yield* s.feed(before);
      // The agent moves on while Haiku is thinking.
      s.control.onCall = () => void s.shells.set("t1", running("t1", "r2"));
      yield* settle(s, 30_000);
      const row = (yield* summaries(s)).find((r) => r.scope === "agent");
      assert.strictEqual(row?.fingerprint, agentFingerprint(before));
      assert.notStrictEqual(row?.fingerprint, agentFingerprint(s.shells.get("t1")!));
    }),
  ),
);

it.effect("a tarefa line is enqueued 90 s after the last member line change", () =>
  withSetup((s) =>
    Effect.gen(function* () {
      s.texts.set("t1", "um");
      s.texts.set("t2", "dois");
      yield* s.feed(running("t1"));
      yield* settle(s, 30_000);
      assert.deepStrictEqual(s.calls, ["agent"]);
      yield* s.feed(running("t2"));
      yield* settle(s, 30_000);
      assert.deepStrictEqual(s.calls, ["agent", "agent"]);
      const due = s.pipeline.queue.list().find((j) => j.key === "tarefa:p1")!.dueAt;
      yield* settle(s, due - s.clock.currentTimeMillisUnsafe() - 1);
      assert.strictEqual(s.calls.length, 2);
      yield* settle(s, 1);
      assert.deepStrictEqual(s.calls, ["agent", "agent", "tarefa"]);
      const row = (yield* summaries(s)).find((r) => r.scope === "tarefa");
      assert.strictEqual(row?.id, "p1");
      assert.strictEqual(due, 150_000);
    }),
  ),
);

it.effect("a restart backfills pending requests and running agents only", () =>
  withSetup((s) =>
    Effect.gen(function* () {
      yield* TestClock.adjust(48 * HOUR);
      const now = s.clock.currentTimeMillisUnsafe();
      const old = utc(now - 24 * HOUR);
      for (let i = 0; i < 40; i++) {
        yield* s.feed(shell({ id: `idle${i}`, projectId: `old${i}`, updatedAt: old }), false);
      }
      const fresh = utc(now - 1 * MIN);
      yield* s.feed({ ...running("r1"), updatedAt: fresh } as PipelineShell, false);
      yield* s.feed({ ...running("r2"), updatedAt: fresh } as PipelineShell, false);
      yield* s.feed({ ...waiting("w1", "q1"), updatedAt: fresh } as PipelineShell, false);
      const keys = s.jobs().filter((k) => !k.startsWith("tarefa:"));
      assert.deepStrictEqual(keys.toSorted(), ["agent:r1", "agent:r2", "request:q1"]);
      assert.deepStrictEqual(
        s.jobs().filter((k) => k.startsWith("tarefa:")),
        ["tarefa:p1"],
      );
    }),
  ),
);

it.effect("a rate-limited call stays queued until the pause ends, and health shows it", () =>
  withSetup((s) =>
    Effect.gen(function* () {
      s.texts.set("t1", "um");
      yield* s.feed(running("t1"));
      yield* TestClock.adjust(30_000);
      const resetAt = s.clock.currentTimeMillisUnsafe() + 10 * MIN;
      s.control.reply = () => ({ status: "rate-limited", resetAt });
      yield* s.pipeline.runDue;
      assert.deepStrictEqual(s.jobs(), ["agent:t1"]);
      assert.strictEqual((yield* s.store.snapshot).health.haikuPausedUntil, resetAt);
      s.control.reply = () => undefined;
      yield* settle(s, 9 * MIN);
      assert.strictEqual(s.calls.length, 1);
      yield* settle(s, MIN);
      assert.strictEqual(s.calls.length, 2);
      assert.strictEqual((yield* s.store.snapshot).health.haikuPausedUntil, undefined);
      assert.strictEqual((yield* summaries(s)).length, 1);
    }),
  ),
);

it.effect("rows match the fingerprints the browser computes from the same shells", () =>
  withSetup((s) =>
    Effect.gen(function* () {
      s.texts.set("t1", "um");
      const a = running("t1");
      const b = waiting("t2", "q1");
      yield* s.feed(a);
      yield* s.feed(b);
      yield* TestClock.adjust(31_000);
      yield* s.pipeline.runDue;
      yield* TestClock.adjust(90_000);
      yield* s.pipeline.runDue;
      const rows = yield* summaries(s);
      const row = (scope: string, id: string) => rows.find((r) => r.scope === scope && r.id === id);
      // The browser: each agent's status from the presented shell, the tarefa's from the strongest.
      const browser = (t: PipelineShell) =>
        resolveThreadStatus(presentThreadShell("env" as EnvironmentId, t));
      assert.deepStrictEqual([browser(a), browser(b)], ["working", "waiting"]);
      assert.strictEqual(row("agent", "t1")?.fingerprint, agentFingerprint(a));
      assert.strictEqual(row("request", "q1")?.fingerprint, "q1");
      assert.strictEqual(
        row("tarefa", "p1")?.fingerprint,
        tarefaFingerprint("waiting", ["working", "waiting"]),
      );
    }),
  ),
);

const subagent = (id: string, over: Record<string, unknown> = {}) =>
  shell({ id, lineage: { parentThreadId: "o1", relationshipToParent: "subagent" }, ...over });

it.effect("a finished sub-agent run stores one part summary; a top-level thread stores none", () =>
  withSetup((s) =>
    Effect.gen(function* () {
      s.texts.set("c1", "entreguei X");
      s.texts.set("t1", "pronto");
      yield* s.feed(subagent("c1", { activeRunId: "r1", status: "running" }));
      yield* s.feed(running("t1", "r1"));
      yield* s.feed(subagent("c1", { latestRunId: "r1", status: "idle" }));
      yield* s.feed(shell({ latestRunId: "r1" }));
      assert.include(s.jobs(), "part:c1");
      assert.notInclude(s.jobs(), "part:t1");
      yield* s.pipeline.runDue;
      assert.strictEqual(s.calls.filter((k) => k === "part").length, 1);
      const parts = (yield* summaries(s)).filter((x) => x.scope === "part");
      assert.deepStrictEqual(
        parts.map((x) => [x.id, x.threadId, x.text, x.fingerprint]),
        [["c1", "c1", "parte", "r1:idle"]],
      );
    }),
  ),
);

it.effect("a refused part job retries after the budget allows it", () =>
  withSetup((s) =>
    Effect.gen(function* () {
      for (let i = 0; i < 60; i++)
        yield* s.budget.run("part", Effect.succeed<HaikuResult>({ status: "invalid-output" }));
      s.texts.set("c1", "entreguei X");
      yield* s.feed(subagent("c1", { activeRunId: "r1", status: "running" }));
      yield* s.feed(subagent("c1", { latestRunId: "r1", status: "failed" }));
      yield* s.pipeline.runDue;
      assert.deepStrictEqual(s.calls, []);
      assert.include(s.jobs(), "part:c1");
      yield* settle(s, HOUR);
      assert.deepStrictEqual(s.calls, ["part"]);
      assert.strictEqual((yield* summaries(s))[0]?.fingerprint, "r1:failed");
    }),
  ),
);
