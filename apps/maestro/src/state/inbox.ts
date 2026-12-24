// oxlint-disable effecttsgo/global-date -- UI code runs in React handlers and hooks, outside an Effect runtime.
import { useAtomValue } from "@effect/atom-react";
import { threadKey } from "@t3tools/client-runtime/state/entities";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type {
  PendingThreadRequests,
  ThreadPendingApproval,
  ThreadPendingUserInput,
} from "@t3tools/client-runtime/state/thread-requests";
import { isProviderNativeSubagentThread } from "@t3tools/contracts/orchestrationV2";
import { type EnvironmentId, type ProjectId, type ThreadId } from "@t3tools/contracts/baseSchemas";
import { type ScopedThreadRef } from "@t3tools/contracts/environment";
import * as Equal from "effect/Equal";
import * as Atom from "effect/reactivity/Atom";

import { activeFocusAtom, splitFocus } from "./focus";
import { environmentThreadDetails, environmentThreadShells } from "./atoms";
import { projectListAtom } from "./shell";
import { freshRow, supervisorAtom, unavailableReason } from "./supervisor";

/** The shell fields the Caixa reads, so tests build fixtures from the real contract types. */
export type InboxShell = Pick<
  EnvironmentThreadShell,
  | "environmentId"
  | "id"
  | "projectId"
  | "title"
  | "lineage"
  | "archivedAt"
  | "hasPendingApprovals"
  | "hasPendingUserInput"
  | "pendingSubagentRequest"
  | "modelSelection"
  | "source"
>;

export interface InboxThread {
  readonly ref: ScopedThreadRef;
  readonly projectId: ProjectId;
  readonly title: string;
  readonly model: string;
  readonly subagent: boolean;
  readonly wantsApproval: boolean;
  readonly wantsInput: boolean;
}

/**
 * The threads that wait on the user, from shells only. A subagent contributes what T3 treats as
 * waiting on the user (its approvals and user-only questions) while its root carries the flag;
 * the coordinating agent answers its other questions.
 * Follows `pendingSubagentRequestsByThread` in client-runtime's threadShell.ts.
 */
export function inboxThreads(shells: ReadonlyArray<InboxShell>): ReadonlyArray<InboxThread> {
  const byId = new Map(shells.map((shell) => [`${shell.environmentId}:${shell.id}`, shell]));
  const threads: InboxThread[] = [];
  for (const shell of shells) {
    if (shell.archivedAt !== null) continue;
    const subagent = shell.lineage.relationshipToParent === "subagent";
    let wantsApproval = shell.hasPendingApprovals;
    let wantsInput = shell.hasPendingUserInput;
    let projectId = shell.projectId;
    if (subagent) {
      const root = byId.get(`${shell.environmentId}:${shell.lineage.rootThreadId}`);
      // Provider-native subagents ask on their parent's card, not as threads of their own.
      if (
        root?.pendingSubagentRequest == null ||
        isProviderNativeSubagentThread({
          lineage: shell.lineage,
          creationSource: shell.source.creationSource,
        })
      ) {
        continue;
      }
      wantsInput &&= shell.source.pendingRuntimeRequest?.userOnly === true;
      projectId = root.projectId;
    }
    if (!wantsApproval && !wantsInput) continue;
    threads.push({
      ref: { environmentId: shell.environmentId, threadId: shell.id },
      projectId,
      title: shell.title,
      model: shell.modelSelection.model,
      subagent,
      wantsApproval,
      wantsInput,
    });
  }
  return threads;
}

export type InboxRequest =
  | { readonly kind: "approval"; readonly approval: ThreadPendingApproval }
  | { readonly kind: "input"; readonly input: ThreadPendingUserInput }
  /** The shell says the thread waits, but its request is not in the loaded detail: "abra a conversa". */
  | { readonly kind: "open" };

export interface InboxEntry {
  /** Stable per request: the thread key, then `:<requestId>` or `:open`. */
  readonly key: string;
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly projectId: ProjectId;
  readonly projectTitle: string;
  readonly threadTitle: string;
  readonly model: string;
  readonly subagent: boolean;
  readonly request: InboxRequest;
  /** What the supervisor wrote about the request, while it still applies. */
  readonly context?: string | null;
}

/** One entry per pending request, grouped by tarefa; a thread's requests come oldest first. */
export function buildInboxEntries(
  threads: ReadonlyArray<InboxThread>,
  pendingOf: (ref: ScopedThreadRef) => PendingThreadRequests | null,
  projectTitle: (environmentId: EnvironmentId, projectId: ProjectId) => string,
  contextOf: (requestId: string) => string | null = () => null,
): ReadonlyArray<InboxEntry> {
  const entries: InboxEntry[] = [];
  for (const thread of threads) {
    const pending = pendingOf(thread.ref);
    const requests: Array<{ createdAt: string; id: string; request: InboxRequest }> = [
      ...(thread.wantsApproval ? (pending?.approvals ?? []) : []).map((approval) => ({
        createdAt: approval.createdAt,
        id: approval.requestId,
        request: { kind: "approval", approval } as const,
      })),
      ...(thread.wantsInput ? (pending?.userInputs ?? []) : []).map((input) => ({
        createdAt: input.createdAt,
        id: input.requestId,
        request: { kind: "input", input } as const,
      })),
    ].toSorted((a, b) => a.createdAt.localeCompare(b.createdAt));
    if (requests.length === 0) {
      requests.push({ createdAt: "", id: "open", request: { kind: "open" } });
    }
    for (const { id, request } of requests) {
      entries.push({
        key: `${threadKey(thread.ref)}:${id}`,
        environmentId: thread.ref.environmentId,
        threadId: thread.ref.threadId,
        projectId: thread.projectId,
        projectTitle: projectTitle(thread.ref.environmentId, thread.projectId),
        threadTitle: thread.title,
        model: thread.model,
        subagent: thread.subagent,
        request,
        context: id === "open" ? null : contextOf(id),
      });
    }
  }
  // Stable: threads of one tarefa stay together in shell order.
  return entries.toSorted((a, b) => a.projectTitle.localeCompare(b.projectTitle));
}

/** One card: a single request, or two or more identical approvals answered together (KTD12). */
export interface InboxItem {
  /** A single entry's key, or `group:` plus the first member's key. */
  readonly key: string;
  readonly members: ReadonlyArray<InboxEntry>;
}

/**
 * Same tarefa, kind, offered decisions, `detail`, `reason`, `pushHooks` and `fullAccessOverride`.
 * Only the ends of `detail` and `reason` are trimmed: an inner newline separates shell commands.
 * `settled` members (already answered) group apart from requests that arrive later.
 */
function groupKey(entry: InboxEntry, settled: ReadonlySet<string>): string | null {
  if (entry.request.kind !== "approval") return null;
  const { approval } = entry.request;
  const detail = approval.detail?.trim();
  if (!detail) return null;
  return JSON.stringify([
    entry.environmentId,
    entry.projectId,
    approval.requestKind,
    approval.options?.map((option) => option.decision).toSorted() ?? null,
    detail,
    approval.reason?.trim() ?? null,
    approval.pushHooks ?? null,
    approval.fullAccessOverride ?? null,
    settled.has(entry.key),
  ]);
}

/** Run on the visible entries; a group sits where its first member sits. */
export function groupInbox(
  entries: ReadonlyArray<InboxEntry>,
  settled: ReadonlySet<string> = new Set(),
): ReadonlyArray<InboxItem> {
  const byKey = new Map<string, InboxEntry[]>();
  for (const entry of entries) {
    const key = groupKey(entry, settled);
    if (key !== null) byKey.set(key, [...(byKey.get(key) ?? []), entry]);
  }
  const items: InboxItem[] = [];
  const emitted = new Set<string>();
  for (const entry of entries) {
    const key = groupKey(entry, settled);
    const members = key === null ? undefined : byKey.get(key);
    if (!members || members.length < 2) {
      items.push({ key: entry.key, members: [entry] });
    } else if (!emitted.has(key!)) {
      emitted.add(key!);
      items.push({ key: `group:${entry.key}`, members });
    }
  }
  return items;
}

const waitingThreadsAtom = Atom.make((get) =>
  inboxThreads(get(environmentThreadShells.threadShellsAtom)),
);

// Only waiting threads get a detail subscription (KTD1); a thread that stops waiting drops its own.
const inboxAtom = Atom.make((get) => {
  const titles = new Map(
    get(projectListAtom).projects.map((project) => [
      `${project.environmentId}:${project.id}`,
      project.title,
    ]),
  );
  const supervisor = get(supervisorAtom);
  return buildInboxEntries(
    get(waitingThreadsAtom),
    (ref) => get(environmentThreadDetails.pendingRequestsAtom(ref)),
    (environmentId, projectId) => titles.get(`${environmentId}:${projectId}`) ?? "",
    // The request id is the row's fingerprint (KTD6).
    (requestId) => freshRow(supervisor, "request", requestId, requestId)?.text ?? null,
  );
}).pipe(
  // Shell ticks while an agent streams rebuild the list; keep the old one when nothing changed.
  Atom.withEquality(
    (previous: ReadonlyArray<InboxEntry>, next: ReadonlyArray<InboxEntry>) =>
      previous.length === next.length &&
      previous.every((entry, index) => {
        const other = next[index]!;
        return (
          entry.key === other.key &&
          entry.projectTitle === other.projectTitle &&
          entry.threadTitle === other.threadTitle &&
          entry.context === other.context &&
          Equal.equals(entry.request, other.request)
        );
      }),
  ),
);

// KTD11: holding runs before grouping. The block's end re-runs it through `activeFocusAtom`.
const focusSplitAtom = Atom.make((get) => {
  const supervisor = get(supervisorAtom);
  return splitFocus({
    entries: get(inboxAtom),
    shells: get(environmentThreadShells.threadShellsAtom),
    focus: get(activeFocusAtom),
    verdicts: supervisor.verdicts,
    triageAvailable: unavailableReason(supervisor) === null,
    now: Date.now(),
  });
});

// R18: visible cards, a group once, held requests out.
const inboxCountAtom = Atom.make((get) => groupInbox(get(focusSplitAtom).visible).length);

const heldKeysAtom = Atom.make((get) => new Set(get(focusSplitAtom).held.map((e) => e.key))).pipe(
  Atom.withEquality(
    (a: ReadonlySet<string>, b: ReadonlySet<string>) =>
      a.size === b.size && [...a].every((k) => b.has(k)),
  ),
);

/** Every pending approval and question across all agents, subagents included, live. */
export const useInbox = (): ReadonlyArray<InboxEntry> => useAtomValue(inboxAtom);

/** Keys of the requests the focus block holds; empty outside a block. */
export const useHeldKeys = (): ReadonlySet<string> => useAtomValue(heldKeysAtom);

/** The badge: visible cards, a group counted once, held requests excluded. */
export const useInboxCount = (): number => useAtomValue(inboxCountAtom);
