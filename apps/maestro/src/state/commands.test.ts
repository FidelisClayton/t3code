// oxlint-disable effecttsgo/any-unknown-in-error-context -- The fake registry runs whatever effect it is given.
// oxlint-disable t3code/no-mock-soup-in-tests -- This test stubs the live T3 server connection, which a unit test cannot run.
import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { describe, expect, it, vi } from "vite-plus/test";

import { vcsActionManager } from "./atoms";
import {
  rollbackToCheckpoint,
  runGitAction,
  sendMessage,
  startOrchestrator,
  startThread,
} from "./commands";

const launches = vi.hoisted(() => [] as Array<Record<string, unknown>>);
const dispatched = vi.hoisted(() => [] as Array<Record<string, unknown>>);
const rpc = vi.hoisted(() => ({ failing: false }));

// The fake stands in for the server: the RPC session behind a registered environment.
vi.mock("../connection/runtime", async () => {
  const { EnvironmentRegistry, EnvironmentSupervisor, AVAILABLE_CONNECTION_STATE } =
    await import("@t3tools/client-runtime/connection");
  const { ORCHESTRATION_V2_WS_METHODS } = await import("@t3tools/contracts/orchestrationV2");
  const Effect = await import("effect/Effect");
  const Layer = await import("effect/Layer");
  const Option = await import("effect/Option");
  const SecureRandom = await import("effect/crypto/SecureRandom");
  const SubscriptionRef = await import("effect/SubscriptionRef");
  const Stream = await import("effect/Stream");
  const { Atom } = await import("effect/reactivity");
  const { ThreadCommandQueue } = await import("@t3tools/client-runtime/state/threads");
  const { EnvironmentShells } = await import("@t3tools/client-runtime/state/shell");

  const client = {
    [ORCHESTRATION_V2_WS_METHODS.dispatchCommand]: (input: Record<string, unknown>) =>
      Effect.suspend(() => {
        if (rpc.failing) return Effect.fail("rpc down" as const);
        dispatched.push(input);
        return Effect.succeed({ sequence: 1 });
      }),
    [ORCHESTRATION_V2_WS_METHODS.launchThread]: (input: Record<string, unknown>) =>
      Effect.suspend(() => {
        if (rpc.failing) return Effect.fail("rpc down" as const);
        launches.push(input);
        return Effect.succeed({ threadId: input.threadId, projection: {}, resumed: false });
      }),
  };
  const session = {
    client,
    initialConfig: Effect.succeed({ environment: { capabilities: {} } }),
    ready: Effect.void,
    probe: Effect.void,
    inboundFrames: Effect.succeed(0),
    awaitingReply: Effect.succeed(false),
    closed: Effect.never,
  };
  const makeSupervisor = Effect.gen(function* () {
    return EnvironmentSupervisor.EnvironmentSupervisor.of({
      target: { environmentId: "env-1", label: "Test" },
      state: yield* SubscriptionRef.make({ ...AVAILABLE_CONNECTION_STATE, phase: "connected" }),
      session: yield* SubscriptionRef.make(Option.some(session)),
      prepared: yield* SubscriptionRef.make(Option.none()),
      connect: Effect.void,
      disconnect: Effect.void,
      retryNow: Effect.void,
    } as never);
  });
  const registry = {
    run: (_environmentId: string, effect: never) =>
      Effect.flatMap(makeSupervisor, (supervisor) =>
        Effect.provideService(effect, EnvironmentSupervisor.EnvironmentSupervisor, supervisor),
      ),
    followStream: (_environmentId: string, stream: import("effect/Stream").Stream<unknown>) =>
      Stream.unwrap(
        Effect.map(makeSupervisor, (supervisor) =>
          Stream.provideService(stream, EnvironmentSupervisor.EnvironmentSupervisor, supervisor),
        ),
      ),
  };
  // The command queue waits for the environment's shell before it dispatches; this one has just loaded.
  const shells = EnvironmentShells.EnvironmentShells.of({
    changes: () => Stream.concat(Stream.make(EnvironmentShells.EMPTY_SHELL_STATE), Stream.never),
  });
  return {
    connectionAtomRuntime: Atom.runtime(
      ThreadCommandQueue.layer.pipe(
        Layer.provide(Layer.succeed(EnvironmentShells.EnvironmentShells, shells)),
        Layer.provideMerge(
          Layer.mergeAll(
            Layer.succeed(EnvironmentRegistry.EnvironmentRegistry, registry as never),
            Layer.succeed(
              SecureRandom.SecureRandom,
              SecureRandom.make((size) => new Uint8Array(size)),
            ),
          ),
        ),
      ),
    ),
  };
});

describe("startThread", () => {
  it("launches a Codex thread that asks before acting", async () => {
    const result = await startThread({
      environmentId: EnvironmentId.make("env-1"),
      projectId: ProjectId.make("project-1"),
      instanceId: "codex",
      model: "gpt-5.1-codex",
      text: "Liste os arquivos",
    });

    expect(result.ok).toBe(true);
    expect(launches).toHaveLength(1);
    expect(launches[0]).toMatchObject({
      projectId: "project-1",
      modelSelection: { instanceId: "codex", model: "gpt-5.1-codex" },
      runtimeMode: "approval-required",
      interactionMode: "default",
      initialMessage: { text: "Liste os arquivos" },
    });
    expect(result.ok && result.value.threadId).toBe(launches[0]?.threadId);
    expect(dispatched).toHaveLength(0);
  });

  it("sends the chosen model options in the model selection", async () => {
    launches.length = 0;
    await startThread({
      environmentId: EnvironmentId.make("env-1"),
      projectId: ProjectId.make("project-1"),
      instanceId: "codex",
      model: "gpt-5.1-codex",
      options: [{ id: "reasoningEffort", value: "high" }],
      text: "oi",
    });
    expect(launches[0]).toMatchObject({
      modelSelection: { options: [{ id: "reasoningEffort", value: "high" }] },
    });
  });

  it("returns a readable error when the RPC fails", async () => {
    rpc.failing = true;
    try {
      const result = await startThread({
        environmentId: EnvironmentId.make("env-1"),
        projectId: ProjectId.make("project-1"),
        instanceId: "codex",
        model: "gpt-5.1-codex",
        text: "oi",
      });
      expect(result.ok).toBe(false);
      expect(!result.ok && result.error).toBeTruthy();
    } finally {
      rpc.failing = false;
    }
  });
});

describe("startOrchestrator", () => {
  const input = {
    environmentId: EnvironmentId.make("env-1"),
    projectId: ProjectId.make("project-1"),
    instanceId: "claudeAgent",
    model: "claude-opus-5-5",
    runtimeMode: "auto" as const,
    goal: "Migrar o painel\ncom testes",
  };

  it("launches with the chosen mode and the goal as title, then tags the thread", async () => {
    launches.length = 0;
    dispatched.length = 0;
    const result = await startOrchestrator(input);

    expect(result.ok).toBe(true);
    expect(launches[0]).toMatchObject({
      runtimeMode: "auto",
      title: "Migrar o painel",
      initialMessage: { text: expect.stringContaining("delegate_task") },
    });
    expect(launches[0]).toMatchObject({
      initialMessage: { text: expect.stringContaining("com testes") },
    });
    expect(dispatched).toEqual([
      expect.objectContaining({
        type: "thread.tag.set",
        threadId: launches[0]?.threadId,
        tag: "maestro-orquestrador",
        tagged: true,
      }),
    ]);
  });

  it("logs a failed tag write and still resolves ok", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    launches.length = 0;
    const original = dispatched.push.bind(dispatched);
    dispatched.push = () => {
      throw new Error("tag rejected");
    };
    try {
      const result = await startOrchestrator(input);
      expect(result.ok).toBe(true);
      expect(warn).toHaveBeenCalled();
    } finally {
      dispatched.push = original;
      warn.mockRestore();
    }
  });
});

describe("sendMessage", () => {
  it("reports an unknown thread as unavailable", async () => {
    const result = await sendMessage(
      { environmentId: EnvironmentId.make("env-1"), threadId: ThreadId.make("missing") },
      "oi",
    );
    expect(result).toEqual({ ok: false, error: "Esta conversa não está mais disponível." });
  });
});

describe("rollbackToCheckpoint", () => {
  it("dispatches a rollback that restores the files", async () => {
    dispatched.length = 0;
    const result = await rollbackToCheckpoint(
      { environmentId: EnvironmentId.make("env-1"), threadId: ThreadId.make("t-1") },
      { checkpointId: "cp-1", scopeId: "scope-1" },
    );
    expect(result.ok).toBe(true);
    expect(dispatched).toHaveLength(1);
    expect(dispatched[0]).toMatchObject({
      type: "checkpoint.rollback",
      threadId: "t-1",
      checkpointId: "cp-1",
      scopeId: "scope-1",
      restoreFiles: true,
    });
  });
});

class RemoteRejected extends Schema.TaggedError<RemoteRejected>()("RemoteRejected", {
  message: Schema.String,
}) {}

describe("runGitAction", () => {
  const scope = { environmentId: EnvironmentId.make("env-1"), cwd: "/repo" };
  const stub = (run: () => Effect.Effect<unknown, unknown>) =>
    vi.spyOn(vcsActionManager, "runStackedAction").mockReturnValue({ label: "test", run } as never);

  it("returns the server message when the action fails", async () => {
    stub(() => Effect.fail(new RemoteRejected({ message: "remote rejected" })));
    const result = await runGitAction(scope, { action: "commit", isDefaultBranch: false });
    expect(result).toEqual({ ok: false, error: "remote rejected" });
  });

  it("asks for confirmation before pushing the default branch", async () => {
    const spy = stub(() => Effect.succeed({}));
    const result = await runGitAction(scope, { action: "push", isDefaultBranch: true });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toContain("confirmação");
    expect(spy).not.toHaveBeenCalled();
  });

  it("pushes the default branch once confirmed", async () => {
    stub(() => Effect.succeed({}));
    const result = await runGitAction(scope, {
      action: "push",
      isDefaultBranch: true,
      confirmedDefaultBranch: true,
    });
    expect(result.ok).toBe(true);
  });
});
