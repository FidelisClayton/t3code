import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";

import type { makeBudget } from "./budget.ts";
import type { Transition } from "./contract.ts";
import type { HaikuRunner } from "./haiku.ts";
import { PRIORITY, type Queue } from "./pipeline.ts";
import { recapPrompt } from "./prompts.ts";
import type { Store } from "./store.ts";

const MINUTE = 60_000;
/** No heartbeat for this long means Clayton left (KTD13). */
const ABSENCE = 5 * MINUTE;
const MAX_EVENTS = 60;
const RETRY = MINUTE;

const EVENT: Record<Transition["kind"], string> = {
  "run-started": "começou uma execução",
  "run-completed": "terminou a execução",
  "run-failed": "falhou",
  "run-interrupted": "foi interrompido",
  "request-opened": "abriu um pedido",
  "request-resolved": "teve um pedido resolvido",
  "subagent-created": "criou um subagente",
};

/** Writes a recap when a heartbeat arrives after an absence. The Haiku call goes through the queue. */
export const makeRecap = (options: {
  readonly store: Store;
  readonly queue: Queue;
  readonly budget: Effect.Success<ReturnType<typeof makeBudget>>;
  readonly haiku: HaikuRunner;
  /** When this supervisor process started; events before it are missing. */
  readonly bootedAt: number;
  readonly describe: (threadId: string) => string;
}) => {
  const { store } = options;

  const write = Effect.fn("recap.write")(function* (leftAt: number, returnedAt: number) {
    const events = (yield* store.snapshot).transitions
      .filter((t) => t.at > leftAt && t.at <= returnedAt)
      .slice(-MAX_EVENTS);
    // shortcut: only the latest boot counts, so an earlier restart inside the window goes unstated.
    const hole = options.bootedAt > leftAt;
    const save = (text: string) => store.addRecap({ leftAt, returnedAt, text, hole });
    if (events.length === 0) {
      yield* save(
        hole
          ? "Sem eventos registrados; o supervisor ficou fora do ar durante parte do tempo."
          : "Nada aconteceu enquanto você esteve fora.",
      );
      return;
    }
    const eventLines = events.map(
      (t) =>
        `${Math.round((t.at - leftAt) / MINUTE)} min após a saída: ${options.describe(t.threadId)} ${EVENT[t.kind]}`,
    );
    if (hole)
      eventLines.push(
        "Aviso: o supervisor ficou fora do ar durante parte desse período; podem faltar eventos.",
      );
    const { prompt, schema } = recapPrompt({ eventLines });
    const result = yield* options.budget.run("recap", options.haiku.run(prompt, schema));
    if (result.status === "refused" || result.status === "rate-limited") {
      return result.status === "rate-limited" && result.resetAt
        ? result.resetAt
        : (yield* Clock.currentTimeMillis) + RETRY;
    }
    // A failed call writes nothing; the browser falls back to its own list.
    const text = result.status === "ok" ? (result.value as { recap?: unknown }).recap : undefined;
    if (typeof text === "string") yield* save(text);
  });

  return {
    /** Stores the heartbeat; after a long enough gap it queues the recap for the gap. */
    heartbeat: Effect.fn("recap.heartbeat")(function* (now: number) {
      const prev = yield* store.lastHeartbeat;
      yield* store.heartbeat(now);
      if (prev === null || now - prev < ABSENCE) return;
      options.queue.add({
        key: `recap:${prev}`,
        priority: PRIORITY.recap,
        dueAt: now,
        run: write(prev, now),
      });
    }),
  };
};
