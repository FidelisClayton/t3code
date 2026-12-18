// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/process-env-in-effect -- Plain Node supervisor process, not an Effect service.
// The supervisor: watches the T3 server as a read-only client and serves Maestro over HTTP.
// Started by scripts/dev.ts, which restarts it alone when it exits.
import * as NodeFS from "node:fs";
import * as NodeHttp from "node:http";
import * as NodePath from "node:path";
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import * as Clock from "effect/Clock";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";

import { makeBudget } from "./budget.ts";
import { makeCodexRunner, parseSupervisorModel } from "./codex.ts";
import { makeCliRunner } from "./haiku.ts";
import { makeHandler, sessionChecker } from "./http.ts";
import { makePipeline } from "./pipeline.ts";
import { makeRecap } from "./recap.ts";
import { makeStore } from "./store.ts";
import {
  makeShellConnector,
  makeShellMirror,
  makeThreadReader,
  runConnection,
} from "./t3Client.ts";
import { makeTransitions } from "./transitions.ts";

const required = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
};

const origin = `http://127.0.0.1:${required("MAESTRO_SERVER_PORT")}`;
const baseDir = required("MAESTRO_BASE_DIR");
const dbPath = required("MAESTRO_SUPERVISOR_DB");
const httpPort = Number(required("MAESTRO_SUPERVISOR_PORT"));
const repoRoot = NodePath.resolve(import.meta.dirname, "../../..");
// Before the program: the SQLite layer opens the file before the program body runs.
NodeFS.mkdirSync(NodePath.dirname(dbPath), { recursive: true });

const program = Effect.gen(function* () {
  const store = yield* makeStore;
  const transitions = makeTransitions(store);
  const mirror = makeShellMirror();
  const reader = makeThreadReader();
  const supervisorModel = parseSupervisorModel(process.env.MAESTRO_SUPERVISOR_MODEL);
  const haiku =
    supervisorModel.provider === "codex"
      ? makeCodexRunner({ env: process.env, model: supervisorModel.model })
      : makeCliRunner({ env: process.env, model: supervisorModel.model });
  const budget = yield* makeBudget({ now: Date.now, setPause: store.setHaikuPause });
  const pipeline = yield* makePipeline({
    store,
    budget,
    haiku,
    shells: mirror.shells,
    tarefaName: mirror.projectTitle,
    readThread: reader.read,
  });
  const recap = makeRecap({
    store,
    queue: pipeline.queue,
    budget,
    haiku,
    bootedAt: yield* Clock.currentTimeMillis,
    describe: (id) => mirror.shells().get(id)?.title ?? id,
  });
  // shortcut: the queue is checked every second, which is fine for one user's few jobs.
  yield* Effect.forkScoped(
    Effect.forever(pipeline.runDue.pipe(Effect.andThen(Effect.sleep("1 second")))),
  );

  yield* Effect.acquireRelease(
    Effect.callback<NodeHttp.Server>((resume) => {
      const server = NodeHttp.createServer(
        makeHandler({
          store,
          checkSession: sessionChecker(origin),
          now: Date.now,
          onHeartbeat: recap.heartbeat,
        }),
      );
      server.once("error", (error) => resume(Effect.die(error)));
      server.listen(httpPort, "127.0.0.1", () => resume(Effect.succeed(server)));
    }),
    (server) =>
      Effect.sync(() => {
        server.closeAllConnections();
        server.close();
      }),
  );

  return yield* runConnection({
    connect: makeShellConnector(
      { origin, repoRoot, baseDir, t3Bin: process.env.MAESTRO_T3_BIN },
      reader,
    ),
    onItem: (item) =>
      Effect.forEach(
        mirror.apply(item),
        (change) => transitions.handle(change).pipe(Effect.andThen(pipeline.onChange(change))),
        { discard: true },
      ),
    setHealth: store.setHealth,
    wait: (refused) => Effect.sleep(Duration.seconds(refused ? 60 : 5)),
  });
}).pipe(Effect.scoped, Effect.provide(NodeSqliteClient.layer({ filename: dbPath })));

NodeRuntime.runMain(program);
