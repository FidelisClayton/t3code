import { useAtomMount, useAtomValue } from "@effect/atom-react";
import { parseThreadKey, threadKey } from "@t3tools/client-runtime/state/entities";
import type { PendingThreadRequests } from "@t3tools/client-runtime/state/thread-requests";
import { createThreadVisitTracker } from "@t3tools/client-runtime/state/thread-visits";
import type { OrchestrationV2ThreadProjection } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";

import {
  environmentCatalog,
  environmentPresentations,
  environmentThreadDetails,
  environmentThreadShells,
  threadEnvironment,
} from "./atoms";
import type { ThreadRef } from "./commands";
import { threadSummaryAtom, type ThreadSummary } from "./shell";

// What the approval and question cards build on.
export {
  fullAccessOverrideExplanation,
  pushHooksApprovalRows,
  type ApprovalDetailRow,
  type PendingThreadRequests,
  type ThreadPendingApproval,
  type ThreadPendingUserInput,
  type ThreadUserInputQuestion,
} from "@t3tools/client-runtime/state/thread-requests";
export {
  buildPendingUserInputAnswers,
  isPendingUserInputOptionSelected,
  setPendingUserInputCustomAnswer,
  togglePendingUserInputOptionSelection,
  type PendingUserInputAnswer,
  type PendingUserInputDraftAnswer,
} from "@t3tools/client-runtime/state/pending-user-input";
export type { ThreadRef } from "./commands";

/** One entry of the conversation: a message, a tool call, an approval, an error. Order is final. */
export type TimelineRow = OrchestrationV2ThreadProjection["visibleTurnItems"][number];
export type TimelineItem = TimelineRow["item"];

export type ThreadLoadState = "loading" | "ready" | "not-found";
/** `reconnecting` covers any lost or refused connection; the view resumes by itself when it returns. */
export type ConnectionState = "connected" | "reconnecting";

export interface ThreadView {
  readonly load: ThreadLoadState;
  readonly connection: ConnectionState;
  /** Null until the sidebar's shell snapshot has the thread. */
  readonly summary: ThreadSummary | null;
  /** Oldest first. Assistant text updates in place while it streams. */
  readonly rows: ReadonlyArray<TimelineRow>;
  /** Approvals and questions the agent waits on, oldest first. */
  readonly pending: PendingThreadRequests;
}

const NO_ROWS: ReadonlyArray<TimelineRow> = [];
const NO_PENDING: PendingThreadRequests = { approvals: [], userInputs: [] };
const LOADING_VIEW: ThreadView = {
  load: "loading",
  connection: "connected",
  summary: null,
  rows: NO_ROWS,
  pending: NO_PENDING,
};
const NO_THREAD_ATOM = Atom.make(LOADING_VIEW);

const threadViewAtom = Atom.family((key: string) => {
  const ref = parseThreadKey(key);
  return Atom.make((get): ThreadView => {
    const state = get(environmentThreadDetails.stateAtom(ref));
    const phase = get(environmentPresentations.connectionPhaseAtom(ref.environmentId));
    const hasData = state.data._tag === "Some";
    return {
      load: state.status === "deleted" ? "not-found" : hasData ? "ready" : "loading",
      connection:
        phase === "reconnecting" || phase === "offline" || phase === "error"
          ? "reconnecting"
          : "connected",
      summary: get(threadSummaryAtom(key)),
      rows: hasData ? get(environmentThreadDetails.visibleTurnItemsAtom(ref)) : NO_ROWS,
      pending: get(environmentThreadDetails.pendingRequestsAtom(ref)) ?? NO_PENDING,
    };
  });
});

/** One thread's live detail. Opening it starts the thread's stream; unmounting the last reader ends it. */
export function useThread(ref: ThreadRef | null): ThreadView {
  return useAtomValue(ref === null ? NO_THREAD_ATOM : threadViewAtom(threadKey(ref)));
}

// A tab in the background is not a user looking at the thread, so a reply that lands there stays unseen.
const tabVisibleAtom = Atom.make((get) => {
  const onChange = () => get.setSelf(document.visibilityState === "visible");
  document.addEventListener("visibilitychange", onChange);
  get.addFinalizer(() => document.removeEventListener("visibilitychange", onChange));
  return document.visibilityState === "visible";
});

const threadVisits = createThreadVisitTracker({
  threadShellAtom: environmentThreadShells.threadShellAtom,
  sessionGenerationAtom: environmentCatalog.sessionGenerationAtom,
  visit: threadEnvironment.visit,
  viewingAtom: tabVisibleAtom,
});

/**
 * While mounted, the user counts as looking at the thread: the server records the visit, so its
 * status reads `done` only for a run that finishes after the user left.
 */
export function useMarkThreadSeen(ref: ThreadRef | null): void {
  useAtomMount(threadVisits(ref));
}
