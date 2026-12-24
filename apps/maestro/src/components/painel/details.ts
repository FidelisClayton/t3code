import { useAtomValue } from "@effect/atom-react";
import type { RuntimeRequestId } from "@t3tools/contracts/baseSchemas";

import { environmentThreadShells } from "~/state/atoms";
import { useInbox } from "~/state/inbox";
import { providerDisplayName } from "~/state/providers";

export interface CardDetails {
  readonly provider: string;
  /** Why the last run failed. */
  readonly error: string | null;
  readonly approval: {
    readonly requestId: RuntimeRequestId;
    readonly detail: string | null;
  } | null;
}

export interface PainelDetails {
  readonly threadCount: number;
  readonly byThread: ReadonlyMap<string, CardDetails>;
}

export const detailsKey = (environmentId: string, threadId: string) =>
  `${environmentId}:${threadId}`;

/** What the board cards need beyond the project views: provider, error text and the pending approval. */
export function usePainelDetails(): PainelDetails {
  const shells = useAtomValue(environmentThreadShells.threadShellsAtom);
  const inbox = useInbox();
  const byThread = new Map<string, CardDetails>();
  for (const shell of shells) {
    const approval = inbox.find(
      (entry) =>
        entry.environmentId === shell.environmentId &&
        entry.threadId === shell.id &&
        entry.request.kind === "approval",
    )?.request;
    byThread.set(detailsKey(shell.environmentId, shell.id), {
      provider: providerDisplayName(shell.providerInstanceId),
      error: shell.runtime?.lastError ?? null,
      approval:
        approval?.kind === "approval"
          ? { requestId: approval.approval.requestId, detail: approval.approval.detail ?? null }
          : null,
    });
  }
  return { threadCount: shells.length, byThread };
}
