// The supervisor: watches the T3 server as a read-only client and serves Maestro over HTTP.
// Started by scripts/dev.ts, which restarts it alone when it exits.
import * as NodeFS from "node:fs";
import * as NodeHttp from "node:http";
import * as NodePath from "node:path";
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";

import { makeHandler, sessionChecker } from "./http.ts";
import { makeStore } from "./store.ts";
import { makeShellConnector, makeShellMirror, runConnection } from "./t3Client.ts";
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

const program = Effect.gen(function* () {
  NodeFS.mkdirSync(NodePath.dirname(dbPath), { recursive: true });
  const store = yield* makeStore;
  const transitions = makeTransitions(store);
  const mirror = makeShellMirror();

  yield* Effect.acquireRelease(
    Effect.callback<NodeHttp.Server>((resume) => {
      const server = NodeHttp.createServer(
        makeHandler({ store, checkSession: sessionChecker(origin), now: Date.now }),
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
    connect: makeShellConnector({ origin, repoRoot, baseDir }),
    onItem: (item) => Effect.forEach(mirror.apply(item), transitions.handle, { discard: true }),
    setHealth: store.setHealth,
    wait: (refused) => Effect.sleep(Duration.seconds(refused ? 60 : 5)),
  });
}).pipe(Effect.scoped, Effect.provide(NodeSqliteClient.layer({ filename: dbPath })));

NodeRuntime.runMain(program);
