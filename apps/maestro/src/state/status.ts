import {
  hasUnseenCompletion,
  resolveThreadListRowStatus,
  type ThreadListRowStatusInput,
} from "@t3tools/client-runtime/state/thread-status";

export type ThreadStatus = "waiting" | "working" | "error" | "done" | "idle";

export type ThreadStatusInput = ThreadListRowStatusInput;

/** The five statuses the sidebar shows, from the status client-runtime lists threads by. */
export function resolveThreadStatus(thread: ThreadStatusInput): ThreadStatus {
  switch (resolveThreadListRowStatus(thread)) {
    case "approval":
    case "input":
      return "waiting";
    case "preparing":
    case "working":
    // At work while the socket reconnects; the thread has not stopped.
    case "connecting":
    case "reconnecting":
      return "working";
    case "failed":
    case "limited":
      return "error";
    case "ready":
      return hasUnseenCompletion(thread) ? "done" : "idle";
    case "request":
      return "idle";
    // The agent waits on work only the user can finish.
    case "action":
      return "waiting";
    // An active run whose environment went offline, or that waits on a child thread, has not stopped.
    case "offline":
      return "working";
    case "waiting":
      return thread.runtime?.status === "running" ? "working" : "idle";
  }
}

// Strongest first: a tarefa shows the strongest status of its agents.
export const STATUS_ORDER: ReadonlyArray<ThreadStatus> = [
  "waiting",
  "error",
  "working",
  "done",
  "idle",
];

export function rollupStatus(statuses: ReadonlyArray<ThreadStatus>): ThreadStatus {
  return STATUS_ORDER.find((status) => statuses.includes(status)) ?? "idle";
}
