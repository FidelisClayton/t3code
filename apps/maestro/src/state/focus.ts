// oxlint-disable effecttsgo/global-date, effecttsgo/global-fetch, effecttsgo/global-timers -- UI code runs in React handlers and hooks, outside an Effect runtime.
import { useAtomValue } from "@effect/atom-react";
import { isProviderNativeSubagentThread } from "@t3tools/contracts/orchestrationV2";
import * as DateTime from "effect/DateTime";
import * as Atom from "effect/reactivity/Atom";

import type { Focus, Verdict } from "../../supervisor/contract.ts";
import type { InboxEntry, InboxShell } from "./inbox";
import { ORCHESTRATOR_TAG } from "./orchestration";
import { supervisorAtom } from "./supervisor";

export interface FocusInput {
  readonly entries: ReadonlyArray<InboxEntry>;
  readonly shells: ReadonlyArray<InboxShell>;
  readonly focus: Focus | null;
  readonly verdicts: Readonly<Record<string, Verdict>>;
  /** R15: false while the stream is down, health reports `desconectado` or `sem acesso`, or Haiku is paused. */
  readonly triageAvailable: boolean;
  readonly now: number;
}

export const focusActive = (focus: Focus | null, now: number): focus is Focus =>
  focus !== null && focus.endedAt === null && now >= focus.startedAt && now < focus.endsAt;

/** KTD11: which requests the block holds. Run before grouping, so a group holds visible requests only. */
export function splitFocus(input: FocusInput): {
  readonly visible: ReadonlyArray<InboxEntry>;
  readonly held: ReadonlyArray<InboxEntry>;
} {
  const { entries, shells, focus, verdicts, triageAvailable, now } = input;
  if (!focusActive(focus, now) || !triageAvailable) return { visible: entries, held: [] };

  const key = (environmentId: string, id: string) => `${environmentId}:${id}`;
  const byId = new Map(shells.map((shell) => [key(shell.environmentId, shell.id), shell]));
  const rootOf = (shell: InboxShell) =>
    shell.lineage.relationshipToParent === "subagent"
      ? byId.get(key(shell.environmentId, shell.lineage.rootThreadId))
      : undefined;
  const orchestrators = new Set<string>();
  for (const shell of shells) {
    if (shell.source.tags?.includes(ORCHESTRATOR_TAG)) {
      orchestrators.add(key(shell.environmentId, shell.id));
    }
    // App-owned sub-agents (KTD9): provider-native ones do not make their parent an orchestrator.
    if (
      shell.lineage.relationshipToParent === "subagent" &&
      !isProviderNativeSubagentThread({
        lineage: shell.lineage,
        creationSource: shell.source.creationSource,
      })
    ) {
      orchestrators.add(key(shell.environmentId, shell.lineage.rootThreadId));
    }
  }
  const waiting = (shell: InboxShell) => shell.hasPendingApprovals || shell.hasPendingUserInput;
  const running = (shell: InboxShell) =>
    shell.archivedAt === null &&
    shell.source.activityRunStatus === "running" &&
    shell.source.blockedOnThreadWait !== true &&
    !waiting(shell);
  const tarefaOf = (shell: InboxShell) => rootOf(shell)?.projectId ?? shell.projectId;

  const visibleByRule = (entry: InboxEntry): boolean => {
    const id = key(entry.environmentId, entry.threadId);
    if (orchestrators.has(id)) return true;
    const shell = byId.get(id);
    if (shell === undefined) return false;
    const tarefa = shells.filter(
      (other) => other.environmentId === entry.environmentId && tarefaOf(other) === entry.projectId,
    );
    if (!tarefa.some(running)) return true;
    const root = rootOf(shell);
    return (
      root !== undefined &&
      orchestrators.has(key(root.environmentId, root.id)) &&
      !shells.some(
        (other) =>
          other !== shell &&
          other.environmentId === shell.environmentId &&
          other.lineage.rootThreadId === shell.lineage.rootThreadId &&
          running(other),
      )
    );
  };

  const createdAt = (entry: InboxEntry): number | null => {
    const { request } = entry;
    if (request.kind === "approval") return Date.parse(request.approval.createdAt);
    if (request.kind === "input") return Date.parse(request.input.createdAt);
    const at = byId.get(key(entry.environmentId, entry.threadId))?.source.pendingRuntimeRequest
      ?.createdAt;
    return at === undefined ? null : DateTime.toEpochMillis(at);
  };

  const visible: InboxEntry[] = [];
  const held: InboxEntry[] = [];
  for (const entry of entries) {
    const at = createdAt(entry);
    const requestId =
      entry.request.kind === "approval"
        ? entry.request.approval.requestId
        : entry.request.kind === "input"
          ? entry.request.input.requestId
          : (byId.get(key(entry.environmentId, entry.threadId))?.source.pendingRuntimeRequest?.id ??
            null);
    const verdict = requestId === null ? undefined : verdicts[requestId]?.verdict;
    const old = at === null || Number.isNaN(at) || at < focus.startedAt;
    (old || verdict === "urgent" || verdict === "failed" || visibleByRule(entry)
      ? visible
      : held
    ).push(entry);
  }
  return { visible, held };
}

/** The running block, cleared by a timer at `endsAt` so held requests release without a reload. */
export const activeFocusAtom = Atom.make((get): Focus | null => {
  const { focus } = get(supervisorAtom);
  const left = focus === null ? 0 : focus.endsAt - Date.now();
  if (!focusActive(focus, Date.now())) return null;
  const timer = setTimeout(() => get.setSelf(null), left);
  get.addFinalizer(() => clearTimeout(timer));
  return focus;
});

export const useActiveFocus = (): Focus | null => useAtomValue(activeFocusAtom);

async function send(init: RequestInit & { url: string }): Promise<boolean> {
  try {
    return (await fetch(init.url, init)).ok;
  } catch {
    return false;
  }
}

export const startFocus = (minutes: 25 | 50 | 90) =>
  send({
    url: "/supervisor/focus",
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ minutes }),
  });

export const endFocus = () => send({ url: "/supervisor/focus", method: "DELETE" });
