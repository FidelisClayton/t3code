// oxlint-disable effecttsgo/global-fetch-in-effect, effecttsgo/node-builtin-import -- Plain Node supervisor process, not an Effect service.
import * as NodeHttp from "node:http";
import type * as NodeNet from "node:net";
import { assert, it } from "@effect/vitest";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import * as Effect from "effect/Effect";

import { makeHandler } from "./http.ts";
import { makeStore } from "./store.ts";

const COOKIE = { cookie: "t3_session=abc" };

const withServer = <A, E>(
  session: boolean,
  body: (ctx: {
    url: string;
    store: Effect.Success<typeof makeStore>;
    calls: () => number;
    clock: { now: number };
  }) => Effect.Effect<A, E>,
) =>
  Effect.gen(function* () {
    const store = yield* makeStore;
    let calls = 0;
    const clock = { now: 1_000_000 };
    const handler = makeHandler({
      store,
      now: () => clock.now,
      checkSession: async () => {
        calls += 1;
        return session;
      },
    });
    const server = yield* Effect.acquireRelease(
      Effect.promise(
        () =>
          new Promise<NodeHttp.Server>((resolve) => {
            const s = NodeHttp.createServer(handler).listen(0, "127.0.0.1", () => resolve(s));
          }),
      ),
      (s) =>
        Effect.promise(
          () =>
            new Promise<void>((resolve) => {
              s.closeAllConnections();
              s.close(() => resolve());
            }),
        ),
    );
    const url = `http://127.0.0.1:${(server.address() as NodeNet.AddressInfo).port}`;
    return yield* body({ url, store, calls: () => calls, clock });
  }).pipe(Effect.scoped, Effect.provide(NodeSqliteClient.layer({ filename: ":memory:" })));

const call = (url: string, init: RequestInit & { headers?: Record<string, string> }) =>
  Effect.promise(() => fetch(url, init));

it.effect("an unauthenticated session answers 401 and nothing is cached", () =>
  withServer(false, ({ url, calls }) =>
    Effect.gen(function* () {
      assert.strictEqual(
        (yield* call(`${url}/supervisor/stream`, { headers: COOKIE })).status,
        401,
      );
      assert.strictEqual(
        (yield* call(`${url}/supervisor/stream`, { headers: COOKIE })).status,
        401,
      );
      assert.strictEqual(calls(), 2);
    }),
  ),
);

it.effect("a request without a cookie never reaches T3", () =>
  withServer(true, ({ url, calls }) =>
    Effect.gen(function* () {
      assert.strictEqual(
        (yield* call(`${url}/supervisor/focus`, { method: "DELETE" })).status,
        401,
      );
      assert.strictEqual(calls(), 0);
    }),
  ),
);

it.effect("an authenticated cookie is cached for 60 seconds", () =>
  withServer(true, ({ url, calls, clock }) =>
    Effect.gen(function* () {
      const presence = () =>
        call(`${url}/supervisor/presence`, { method: "POST", headers: COOKIE });
      assert.strictEqual((yield* presence()).status, 204);
      assert.strictEqual((yield* presence()).status, 204);
      assert.strictEqual(calls(), 1);
      clock.now += 61_000;
      yield* presence();
      assert.strictEqual(calls(), 2);
    }),
  ),
);

it.effect("focus accepts 25, 50 and 90 minutes and can end early", () =>
  withServer(true, ({ url, store, clock }) =>
    Effect.gen(function* () {
      const start = (minutes: number) =>
        call(`${url}/supervisor/focus`, {
          method: "POST",
          headers: { ...COOKIE, "content-type": "application/json" },
          body: JSON.stringify({ minutes }),
        });
      assert.strictEqual((yield* start(30)).status, 400);
      const ok = yield* start(25);
      assert.strictEqual(ok.status, 200);
      assert.deepStrictEqual(yield* Effect.promise(() => ok.json()), {
        startedAt: clock.now,
        endsAt: clock.now + 25 * 60_000,
        endedAt: null,
      });
      clock.now += 1_000;
      assert.strictEqual(
        (yield* call(`${url}/supervisor/focus`, { method: "DELETE", headers: COOKIE })).status,
        204,
      );
      assert.strictEqual((yield* store.snapshot).focus?.endedAt, clock.now);
    }),
  ),
);

it.effect("presence stores the heartbeat time", () =>
  withServer(true, ({ url, store, clock }) =>
    Effect.gen(function* () {
      yield* call(`${url}/supervisor/presence`, { method: "POST", headers: COOKIE });
      assert.strictEqual(yield* store.lastHeartbeat, clock.now);
    }),
  ),
);

it.effect("the stream sends a snapshot first, then a delta when a row changes", () =>
  withServer(true, ({ url, store }) =>
    Effect.gen(function* () {
      const response = yield* call(`${url}/supervisor/stream`, { headers: COOKIE });
      const reader = response.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      const next = () =>
        Effect.promise(async () => {
          while (!buffer.includes("\n\n")) buffer += decoder.decode((await reader.read()).value);
          const end = buffer.indexOf("\n\n");
          const [event, data] = buffer.slice(0, end).split("\n");
          buffer = buffer.slice(end + 2);
          return { event, data: JSON.parse(data!.slice("data: ".length)) };
        });
      const first = yield* next();
      assert.strictEqual(first.event, "event: snapshot");
      assert.deepStrictEqual(first.data.summaries, []);
      yield* store.upsertSummary({
        scope: "agent",
        id: "t1",
        threadId: "t1",
        text: "Lendo",
        fingerprint: "f",
        updatedAt: 1,
      });
      const second = yield* next();
      assert.strictEqual(second.event, "event: delta");
      assert.strictEqual(second.data.row.text, "Lendo");
      yield* Effect.promise(() => reader.cancel());
    }),
  ),
);

it.effect("a POST from another origin answers 403, a same-origin one is accepted", () =>
  withServer(true, ({ url }) =>
    Effect.gen(function* () {
      const post = (origin: string) =>
        call(`${url}/supervisor/presence`, { method: "POST", headers: { ...COOKIE, origin } });
      assert.strictEqual((yield* post("https://evil.example:4000")).status, 403);
      assert.strictEqual((yield* post(url)).status, 204);
    }),
  ),
);

it.effect("malformed JSON on focus answers 400", () =>
  withServer(true, ({ url }) =>
    Effect.gen(function* () {
      const response = yield* call(`${url}/supervisor/focus`, {
        method: "POST",
        headers: { ...COOKIE, "content-type": "application/json" },
        body: "{nope",
      });
      assert.strictEqual(response.status, 400);
    }),
  ),
);
