import { assert, it } from "@effect/vitest";
import type { OrchestrationV2ShellStreamItem } from "@t3tools/contracts";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Stream from "effect/Stream";

import type { Health } from "./contract.ts";
import { AccessRefused, ConnectError, type makeShellConnector, runConnection } from "./t3Client.ts";

const item = { kind: "cursor", sequence: 1 } as OrchestrationV2ShellStreamItem;

it.effect("retries an unreachable server and reports it instead of exiting", () =>
  Effect.gen(function* () {
    const health: Health["connection"][] = [];
    const seen = yield* Deferred.make<void>();
    let calls = 0;
    const fiber = yield* Effect.forkChild(
      runConnection({
        connect: Effect.suspend((): ReturnType<typeof makeShellConnector> => {
          calls += 1;
          if (calls === 1) return Effect.fail(new ConnectError({ cause: "ECONNREFUSED" }));
          if (calls === 2) return Effect.fail(new AccessRefused());
          return Effect.succeed(Stream.make(item));
        }),
        onItem: () => Deferred.succeed(seen, undefined).pipe(Effect.asVoid),
        setHealth: (h) => Effect.sync(() => void health.push(h.connection)),
        wait: () => Effect.void,
      }),
    );
    yield* Deferred.await(seen);
    assert.deepStrictEqual(health.slice(0, 3), ["desconectado", "sem acesso", "conectado"]);
    yield* Fiber.interrupt(fiber);
  }),
);
