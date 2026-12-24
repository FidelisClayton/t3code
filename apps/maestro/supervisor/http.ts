// oxlint-disable effecttsgo/global-fetch, effecttsgo/node-builtin-import -- Plain Node supervisor process, not an Effect service.
import * as NodeCrypto from "node:crypto";
import type * as NodeHttp from "node:http";
import * as Effect from "effect/Effect";
import type * as SqlError from "effect/sql/SqlError";
import * as Schema from "effect/Schema";

import { FocusRequest, type StreamDelta } from "./contract.ts";
import type { Store } from "./store.ts";

const SESSION_CACHE_MS = 60_000;
const decodeFocusRequest = Schema.decodeUnknownOption(FocusRequest);

export interface HttpDeps {
  readonly store: Store;
  /** True only when T3 says the cookie belongs to a signed-in session. */
  readonly checkSession: (cookie: string) => Promise<boolean>;
  readonly now: () => number;
  /** Runs on each presence heartbeat; defaults to storing it. The recap watches it. */
  readonly onHeartbeat?: (now: number) => Effect.Effect<unknown, SqlError.SqlError>;
}

/** Asks the T3 server whether a cookie is signed in. It answers 200 with `authenticated: false` for a bad one. */
export const sessionChecker =
  (origin: string) =>
  async (cookie: string): Promise<boolean> => {
    const response = await fetch(`${origin}/api/auth/session`, { headers: { cookie } });
    if (!response.ok) return false;
    return ((await response.json()) as { authenticated?: boolean }).authenticated === true;
  };

const readBody = async (req: NodeHttp.IncomingMessage) => {
  let text = "";
  for await (const chunk of req) text += chunk;
  return text;
};

const sse = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

export const makeHandler = (deps: HttpDeps) => {
  // shortcut: expired entries are only replaced on reuse, never swept. One user has a handful of cookies.
  const admitted = new Map<string, number>();

  const admit = async (cookie: string): Promise<boolean> => {
    const key = NodeCrypto.createHash("sha256").update(cookie).digest("hex");
    if ((admitted.get(key) ?? 0) > deps.now()) return true;
    if (!(await deps.checkSession(cookie))) return false;
    admitted.set(key, deps.now() + SESSION_CACHE_MS);
    return true;
  };

  const stream = async (req: NodeHttp.IncomingMessage, res: NodeHttp.ServerResponse) => {
    // Subscribe before reading the snapshot; deltas that arrive meanwhile wait their turn.
    const pending: StreamDelta[] = [];
    let ready = false;
    const write = (delta: StreamDelta) => res.write(sse("delta", delta));
    const unsubscribe = deps.store.subscribe((delta) =>
      ready ? write(delta) : pending.push(delta),
    );
    req.on("close", unsubscribe);
    const snapshot = await Effect.runPromise(deps.store.snapshot);
    res.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-cache",
      "x-accel-buffering": "no",
    });
    res.write(sse("snapshot", snapshot));
    pending.forEach(write);
    ready = true;
  };

  return (req: NodeHttp.IncomingMessage, res: NodeHttp.ServerResponse): void => {
    const respond = (status: number, body?: unknown) => {
      res.writeHead(status, body === undefined ? {} : { "content-type": "application/json" });
      res.end(body === undefined ? undefined : JSON.stringify(body));
    };
    void (async () => {
      const path = new URL(req.url ?? "/", "http://supervisor").pathname;
      const route = `${req.method} ${path}`;
      if (
        ![
          "GET /supervisor/stream",
          "POST /supervisor/focus",
          "DELETE /supervisor/focus",
          "POST /supervisor/presence",
        ].includes(route)
      ) {
        return respond(404);
      }
      // SameSite=Lax sends the cookie from other ports on this host; a foreign page must not change state.
      const origin = req.method === "POST" ? req.headers.origin : undefined;
      if (
        origin !== undefined &&
        (!URL.canParse(origin) || new URL(origin).host !== req.headers.host)
      )
        return respond(403);
      const cookie = req.headers.cookie;
      if (!cookie || !(await admit(cookie))) return respond(401);
      switch (route) {
        case "GET /supervisor/stream":
          return await stream(req, res);
        case "POST /supervisor/focus": {
          const raw: unknown = await readBody(req)
            .then(JSON.parse)
            .catch(() => undefined);
          const body = decodeFocusRequest(raw);
          if (body._tag === "None") return respond(400);
          return respond(
            200,
            await Effect.runPromise(deps.store.startFocus(body.value.minutes, deps.now())),
          );
        }
        case "DELETE /supervisor/focus":
          await Effect.runPromise(deps.store.endFocus(deps.now()));
          return respond(204);
        default:
          await Effect.runPromise((deps.onHeartbeat ?? deps.store.heartbeat)(deps.now()));
          return respond(204);
      }
    })().catch(() => (res.headersSent ? res.end() : respond(500)));
  };
};
