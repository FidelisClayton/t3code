// Read-only client of the T3 server. It never dispatches a command or calls a write RPC (R7).
import * as NodeChildProcess from "node:child_process";
import * as NodePath from "node:path";
import * as NodeWS from "@effect/platform-node/NodeWS";
import {
  ORCHESTRATION_PROTOCOL_VERSION,
  ORCHESTRATION_V2_WS_METHODS,
  type OrchestrationV2ShellStreamItem,
  WsRpcGroup,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { RpcClient, RpcSerialization } from "effect/rpc";
import { Socket } from "effect/socket";

import type { Health } from "./contract.ts";
import type { ShellChange, ShellLike } from "./transitions.ts";

type ShellItem = OrchestrationV2ShellStreamItem;
type Thread = Extract<ShellItem, { kind: "thread.updated" }>["thread"];

/** The shells of every active thread, kept up to date from the shell stream. */
export const makeShellMirror = () => {
  const shells = new Map<string, Thread>();
  const upsert = (thread: Thread, live: boolean): ShellChange<Thread> => {
    const prev = shells.get(thread.id);
    shells.set(thread.id, thread);
    return { kind: "upserted", thread, prev, live };
  };
  return {
    shells: (): ReadonlyMap<string, Thread> => shells,
    /** The changes one stream item makes, in order. */
    apply: (item: ShellItem): ReadonlyArray<ShellChange<Thread>> => {
      if (item.kind === "snapshot") return item.snapshot.threads.map((t) => upsert(t, false));
      if (item.kind === "thread.updated") {
        // Archived threads leave the mirror's view; T3 reports removal separately.
        return item.location === "active" ? [upsert(item.thread, true)] : [];
      }
      if (item.kind === "thread.removed") {
        shells.delete(item.threadId);
        return [{ kind: "removed", threadId: item.threadId }];
      }
      return [];
    },
  };
};

export type { ShellChange, ShellLike };

/** T3 turned the token away. */
export class AccessRefused extends Schema.TaggedError<AccessRefused>()("AccessRefused", {}) {}
export class ConnectError extends Schema.TaggedError<ConnectError>()("ConnectError", {
  cause: Schema.Unknown,
}) {}

const isRefused = Schema.is(AccessRefused);
const connectError = (cause: unknown) => (isRefused(cause) ? cause : new ConnectError({ cause }));

export interface T3ClientConfig {
  readonly origin: string;
  readonly repoRoot: string;
  readonly baseDir: string;
}

const execFile = (file: string, args: ReadonlyArray<string>, cwd: string) =>
  new Promise<string>((resolve, reject) =>
    NodeChildProcess.execFile(file, [...args], { cwd }, (error, stdout) =>
      error ? reject(error) : resolve(stdout.trim()),
    ),
  );

/** Opens one authenticated shell stream. The caller's scope owns the socket. */
export const makeShellConnector = (config: T3ClientConfig) => {
  let token: string | undefined;
  const issueToken = () =>
    execFile(
      process.execPath,
      [
        NodePath.join(config.repoRoot, "apps/server/src/bin.ts"),
        "auth",
        "session",
        "issue",
        "--token-only",
        "--scope",
        "orchestration:read",
        "--label",
        "maestro-supervisor",
        "--base-dir",
        config.baseDir,
      ],
      config.repoRoot,
    );
  const ticket = async (bearer: string) => {
    const response = await fetch(`${config.origin}/api/auth/websocket-ticket`, {
      method: "POST",
      headers: { authorization: `Bearer ${bearer}` },
    });
    if (response.status === 401 || response.status === 403) throw new AccessRefused();
    if (!response.ok) throw new Error(`ticket request answered ${response.status}`);
    return ((await response.json()) as { ticket: string }).ticket;
  };
  /** A refused token is replaced once; a second refusal means this client has no access. */
  const freshTicket = async () => {
    token ??= await issueToken();
    try {
      return await ticket(token);
    } catch (error) {
      if (!isRefused(error)) throw error;
      token = await issueToken();
      return await ticket(token);
    }
  };

  return Effect.gen(function* () {
    const wsTicket = yield* Effect.tryPromise({ try: freshTicket, catch: connectError });
    // Built into the caller's scope: providing it inline would close the socket on return.
    const protocol = yield* Layer.build(
      RpcClient.layerProtocolSocket().pipe(
        Layer.provide(
          Socket.layerWebSocket(
            `${config.origin.replace(/^http/, "ws")}/ws?orchestrationProtocol=${ORCHESTRATION_PROTOCOL_VERSION}&wsTicket=${encodeURIComponent(wsTicket)}`,
          ),
        ),
        Layer.provide(RpcSerialization.layerJson),
        Layer.provide(NodeWS.layerWebSocketConstructor),
      ),
    );
    const client = yield* RpcClient.make(WsRpcGroup).pipe(Effect.provideContext(protocol));
    // A fresh snapshot each time: the shell snapshot is small for one user.
    return client[ORCHESTRATION_V2_WS_METHODS.subscribeShell]({}).pipe(
      Stream.mapError((cause) => new ConnectError({ cause })),
    );
  }).pipe(Effect.mapError(connectError));
};

type Connector = ReturnType<typeof makeShellConnector>;

/**
 * Connects, feeds every item to `onItem`, and starts over when the stream ends or fails.
 * It never returns, so an unreachable server shows as `desconectado` instead of an exit.
 */
export const runConnection = <E>(options: {
  readonly connect: Connector;
  readonly onItem: (item: ShellItem) => Effect.Effect<void, E>;
  readonly setHealth: (health: Health) => Effect.Effect<void>;
  /** The pause between attempts; `refused` when the last one was turned away. */
  readonly wait: (refused: boolean) => Effect.Effect<void>;
}): Effect.Effect<never> => {
  const attempt = Effect.scoped(
    Effect.gen(function* () {
      const stream = yield* options.connect;
      yield* options.setHealth({ connection: "conectado" });
      yield* Stream.runForEach(stream, options.onItem);
    }),
  );
  return Effect.forever(
    Effect.gen(function* () {
      const result = yield* Effect.result(attempt);
      const refused = Result.isFailure(result) && isRefused(result.failure);
      if (Result.isFailure(result))
        yield* Effect.logWarning(`T3 connection lost: ${String(result.failure)}`);
      yield* options.setHealth({ connection: refused ? "sem acesso" : "desconectado" });
      yield* options.wait(refused);
    }),
  );
};
