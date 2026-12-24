import { useAtomValue } from "@effect/atom-react";
import { findRevertCheckpoint } from "@t3tools/client-runtime/state/thread-checkpoints";
import {
  orchestrationV2RunWorkStartedAt,
  type OrchestrationV2ThreadProjection,
} from "@t3tools/contracts/orchestrationV2";
import * as DateTime from "effect/DateTime";

import { environmentThreadDetails } from "~/state/atoms";
import type { ThreadRef } from "~/state/commands";

type Structure = Pick<OrchestrationV2ThreadProjection, "runs" | "checkpoints" | "checkpointScopes">;

export interface RunTimes {
  readonly startedAt: number;
  readonly completedAt: number | null;
  readonly active: boolean;
  /** The checkpoint that puts files back as this run left them; null when none can. */
  readonly rewind: { readonly checkpointId: string; readonly scopeId: string } | null;
}

const ACTIVE = new Set(["starting", "running"]);
const ms = DateTime.toEpochMillis;

export function deriveRunTimes(structure: Structure | null): ReadonlyMap<string, RunTimes> {
  const out = new Map<string, RunTimes>();
  if (structure === null) return out;
  const anyActive = structure.runs.some((run) => ACTIVE.has(run.status));
  for (const run of structure.runs) {
    const checkpoint = findRevertCheckpoint(structure, run.ordinal);
    out.set(run.id, {
      startedAt: ms(orchestrationV2RunWorkStartedAt(run)),
      completedAt: run.completedAt ? ms(run.completedAt) : null,
      active: ACTIVE.has(run.status),
      rewind:
        !anyActive && checkpoint?.status === "ready" && checkpoint.conversationOnly !== true
          ? { checkpointId: checkpoint.id, scopeId: checkpoint.scopeId }
          : null,
    });
  }
  return out;
}

/** Run times of the thread, by run id. Quiet: it does not change while a reply streams. */
export function useRunTimes(ref: ThreadRef): ReadonlyMap<string, RunTimes> {
  return deriveRunTimes(
    useAtomValue(environmentThreadDetails.quietThreadAtom(ref))?.projection ?? null,
  );
}
