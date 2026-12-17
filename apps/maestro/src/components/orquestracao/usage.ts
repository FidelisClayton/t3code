import { useAtomValue } from "@effect/atom-react";
import {
  deriveLatestContextWindowSnapshot,
  keptProviderTurns,
  latestProviderTurnTokenUsage,
  type ContextWindowSnapshot,
} from "@t3tools/client-runtime/state/context-window";
import type {
  ThreadStructure,
  ThreadStructureTurnItem,
} from "@t3tools/client-runtime/state/models";

import { environmentThreadDetails } from "~/state/atoms";
import type { ThreadRef } from "~/state/commands";

type UsageStructure = Pick<
  ThreadStructure,
  "thread" | "contextTransfers" | "providerThreads" | "providerTurns" | "runs" | "attempts"
>;

/** The thread's tokens in context and the window it fills, as web's context meter reads them. */
export function deriveThreadUsage(
  projection: UsageStructure | null,
  items: ReadonlyArray<{ readonly item: ThreadStructureTurnItem }> = [],
): ContextWindowSnapshot | null {
  if (projection === null) return null;
  const providerThread = projection.providerThreads.find(
    (thread) => thread.id === projection.thread.activeProviderThreadId,
  );
  const live = latestProviderTurnTokenUsage(
    keptProviderTurns(projection),
    projection,
    providerThread,
  );
  return deriveLatestContextWindowSnapshot(items, live, providerThread);
}

/** Null until the thread's detail has loaded. Reading it subscribes the thread. */
export function useThreadUsage(ref: ThreadRef): ContextWindowSnapshot | null {
  const detail = useAtomValue(environmentThreadDetails.quietThreadAtom(ref));
  return deriveThreadUsage(detail?.projection ?? null);
}
