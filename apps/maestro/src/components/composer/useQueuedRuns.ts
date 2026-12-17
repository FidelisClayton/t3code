import { useAtomValue } from "@effect/atom-react";

import { environmentThreadDetails } from "~/state/atoms";
import type { ThreadRef } from "~/state/commands";
import type { QueuedRun } from "./QueuedSends";

const NONE: ReadonlyArray<QueuedRun> = [];

/** The thread's runs waiting for their turn, in queue order. */
export function useQueuedRuns(ref: ThreadRef): ReadonlyArray<QueuedRun> {
  const queuedRuns = useAtomValue(environmentThreadDetails.queueWorkflowAtom(ref))?.queuedRuns;
  return !queuedRuns || queuedRuns.length === 0
    ? NONE
    : queuedRuns.map(({ run, text }) => ({
        id: run.id,
        position: run.queuePosition ?? null,
        held: run.queueHeld === true,
        text,
      }));
}
