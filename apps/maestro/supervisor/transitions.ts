import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";

import type { Transition } from "./contract.ts";
import type { Store } from "./store.ts";

/** The part of a thread shell the event log reads. */
export interface ShellLike {
  readonly id: string;
  readonly projectId: string;
  readonly activeRunId: string | null;
  readonly status: string;
  readonly pendingRuntimeRequest: { readonly id: string } | null;
  readonly lineage: { readonly relationshipToParent: string | null };
  readonly createdAt: { readonly epochMilliseconds: number };
}

export type ShellChange<S extends ShellLike = ShellLike> =
  | {
      readonly kind: "upserted";
      readonly thread: S;
      /** Absent the first time the supervisor sees the thread. */
      readonly prev: S | undefined;
      /** From a thread.updated item, as opposed to a snapshot that may predate the supervisor. */
      readonly live: boolean;
    }
  | { readonly kind: "removed"; readonly threadId: string };

/** A thread this young that we never saw before is a new sub-agent, not an idle one waking up. */
const NEW_THREAD_MS = 60_000;

type Found = Pick<Transition, "kind" | "requestId">;

const runEnd = (status: string): Transition["kind"] =>
  status === "failed"
    ? "run-failed"
    : status === "interrupted" || status === "cancelled"
      ? "run-interrupted"
      : "run-completed";

const diffShell = (
  prev: ShellLike | undefined,
  next: ShellLike,
  now: number,
  live: boolean,
): ReadonlyArray<Found> => {
  const found: Found[] = [];
  if (prev?.activeRunId && next.activeRunId !== prev.activeRunId) {
    found.push({ kind: runEnd(next.status), requestId: null });
  }
  if (next.activeRunId && next.activeRunId !== prev?.activeRunId) {
    found.push({ kind: "run-started", requestId: null });
  }
  const before = prev?.pendingRuntimeRequest?.id;
  const after = next.pendingRuntimeRequest?.id;
  if (before && before !== after) found.push({ kind: "request-resolved", requestId: before });
  if (after && after !== before) found.push({ kind: "request-opened", requestId: after });
  if (
    live &&
    !prev &&
    next.lineage.relationshipToParent === "subagent" &&
    now - next.createdAt.epochMilliseconds < NEW_THREAD_MS
  ) {
    found.push({ kind: "subagent-created", requestId: null });
  }
  return found;
};

export const makeTransitions = (store: Store) => ({
  handle: Effect.fn("transitions.handle")(function* (change: ShellChange) {
    if (change.kind === "removed") {
      yield* store.removeThread(change.threadId);
      return;
    }
    // The first snapshot is a baseline, not news.
    if (!change.live && !change.prev) return;
    const at = yield* Clock.currentTimeMillis;
    const found = diffShell(change.prev, change.thread, at, change.live);
    for (const f of found) {
      yield* store.recordTransition({
        threadId: change.thread.id,
        tarefaId: change.thread.projectId,
        at,
        ...f,
      });
    }
  }),
});
