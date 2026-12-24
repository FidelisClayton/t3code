import { useAtomValue } from "@effect/atom-react";
import {
  threadRuntimeIsActive,
  type EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/models";
import {
  buildCheckpointDiffTargets,
  type CheckpointDiffResult,
} from "@t3tools/client-runtime/state/threads";
import type { ThreadCheckpointSummary } from "@t3tools/client-runtime/state/thread-checkpoints";
import {
  buildMenuItems,
  resolveQuickAction,
  type GitActionMenuItem,
  type GitQuickAction,
} from "@t3tools/client-runtime/state/vcs";
import type { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { VcsStatusResult } from "@t3tools/contracts/git";
import * as DateTime from "effect/DateTime";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";

import {
  environmentThreadDetails,
  environmentThreadShells,
  orchestrationEnvironment,
  reviewEnvironment,
  vcsActionManager,
  vcsEnvironment,
} from "./atoms";
import type { ThreadRef } from "./commands";
import { gitActionLabel, gitDisabledReason, type GitItem } from "./gitCopy";
import { isInProgress, type AgentShell } from "./projects";
import { latestActivityAt, projectListAtom, type ProjectSummary } from "./shell";

/** The shell fields Revisão reads on top of the agent's own. */
export type CheckoutShell = AgentShell & Pick<EnvironmentThreadShell, "worktreePath" | "runtime">;

export interface CheckoutAgent {
  readonly id: ThreadId;
  readonly title: string;
}

export interface CheckoutGroup {
  /** The directory the agents work in: their worktree, or the project's workspace root. */
  readonly cwd: string;
  /** The project's in-progress agents here, newest activity first. */
  readonly agents: ReadonlyArray<CheckoutAgent>;
  /** Any non-archived thread in this checkout is running, listed or not (KTD6). */
  readonly anyAgentRunning: boolean;
}

/**
 * Groups the project's in-progress agents by checkout. `shells` is every thread of the
 * environment, unfiltered: snoozed, settled and subagent threads still count as running.
 */
export function groupCheckouts(
  project: ProjectSummary,
  shells: ReadonlyArray<CheckoutShell>,
  now: string,
): CheckoutGroup[] {
  const groups = new Map<string, { agents: CheckoutShell[]; running: boolean }>();
  const group = (cwd: string) => {
    let entry = groups.get(cwd);
    if (entry === undefined) groups.set(cwd, (entry = { agents: [], running: false }));
    return entry;
  };
  const own = shells.filter((s) => s.projectId === project.id);
  for (const shell of own.toSorted((a, b) =>
    latestActivityAt(b).localeCompare(latestActivityAt(a)),
  )) {
    if (shell.archivedAt === null && isInProgress(shell, now)) {
      group(shell.worktreePath ?? project.workspaceRoot).agents.push(shell);
    }
  }
  for (const shell of shells) {
    // Another project's thread shares the checkout only through an explicit worktree.
    const cwd =
      shell.worktreePath ?? (shell.projectId === project.id ? project.workspaceRoot : null);
    const entry = cwd === null ? undefined : groups.get(cwd);
    if (entry !== undefined && shell.archivedAt === null && threadRuntimeIsActive(shell.runtime)) {
      entry.running = true;
    }
  }
  return [...groups].map(([cwd, { agents, running }]) => ({
    cwd,
    agents: agents.map((a) => ({ id: a.id, title: a.title })),
    anyAgentRunning: running,
  }));
}

const projectKey = (ref: { environmentId: EnvironmentId; projectId: ProjectId }) =>
  `${ref.environmentId}\u0000${ref.projectId}`;

const NO_CHECKOUTS: ReadonlyArray<CheckoutGroup> = [];

// shortcut: "now" is read when a shell changes, like projects.ts; the 7-day window moves on the next change.
const checkoutsAtom = Atom.family((key: string) => {
  const [environmentId, projectId] = key.split("\u0000") as [EnvironmentId, ProjectId];
  return Atom.make((get): ReadonlyArray<CheckoutGroup> => {
    const shells = get(environmentThreadShells.threadShellsAtom).filter(
      (s) => s.environmentId === environmentId,
    );
    const project = get(projectListAtom).projects.find(
      (p) => p.environmentId === environmentId && p.id === projectId,
    );
    return project === undefined
      ? NO_CHECKOUTS
      : groupCheckouts(project, shells, DateTime.formatIso(DateTime.nowUnsafe()));
  });
});

/** The project's in-progress agents grouped by checkout. Agents in one group have mixed changes. */
export const useCheckouts = (ref: {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
}): ReadonlyArray<CheckoutGroup> => useAtomValue(checkoutsAtom(projectKey(ref)));

const NO_STATUS_ATOM = Atom.make<VcsStatusResult | null>(null);
const statusAtom = Atom.family((key: string) => {
  const [environmentId, cwd] = key.split("\u0000") as [EnvironmentId, string];
  return Atom.map(
    vcsEnvironment.status({ environmentId, input: { cwd, omitWorkingTreeFiles: false } }),
    (result) => AsyncResult.getOrElse(result, () => null) as VcsStatusResult | null,
  );
});

/** The checkout's git state (branch, ahead and behind, changed files, PR), live; null until known. */
export const useGitStatus = (
  environmentId: EnvironmentId,
  cwd: string | null,
): VcsStatusResult | null =>
  useAtomValue(cwd === null ? NO_STATUS_ATOM : statusAtom(`${environmentId}\u0000${cwd}`));

/** A git action of this checkout is running. */
export const useGitBusy = (scope: {
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
}): boolean => useAtomValue(vcsActionManager.stateAtom(scope)).isRunning;

export interface ReviewActions {
  readonly quick: {
    readonly kind: GitQuickAction["kind"];
    readonly action: GitQuickAction["action"];
    readonly label: string;
    readonly disabled: boolean;
    /** pt-BR, set while disabled. */
    readonly reason: string | null;
  };
  readonly items: ReadonlyArray<{
    readonly id: GitActionMenuItem["id"];
    readonly dialogAction: GitActionMenuItem["dialogAction"];
    readonly label: string;
    readonly disabled: boolean;
    readonly reason: string | null;
  }>;
  /** Pushing or opening a PR from the default branch asks first (`requiresDefaultBranchConfirmation`). */
  readonly isDefaultBranch: boolean;
}

const ITEM_LABEL = { commit: "Commit", push: "Push", create_pr: "Criar PR", pr: "Ver PR" } as const;

// Maestro writes its own pt-BR labels, and GT is never initialized here, so the default
// resolver (gt-i18n's mSource) would throw. The cast is because M is a gt-i18n type Maestro does not depend on.
const noGtLabels = (() => "") as unknown as Parameters<typeof resolveQuickAction>[4];

/**
 * What the buttons do and say. Enabled state and the action come from client-runtime; every
 * word is pt-BR from gitCopy. A running agent or git action disables everything.
 */
export function buildReviewActions(input: {
  readonly status: VcsStatusResult | null;
  readonly busy: boolean;
  readonly agentRunning: boolean;
}): ReviewActions {
  const { status, busy, agentRunning } = input;
  const blocked = busy || agentRunning;
  const hasOriginRemote = status?.hasPrimaryRemote ?? false;
  const ctx = { status, busy, agentRunning, hasOriginRemote };
  const isDefaultBranch = status?.isDefaultRef ?? false;
  const quick = resolveQuickAction(status, blocked, isDefaultBranch, hasOriginRemote, noGtLabels);
  const label =
    quick.kind === "run_pull"
      ? "Pull"
      : quick.kind === "open_pr"
        ? ITEM_LABEL.pr
        : quick.action !== undefined
          ? gitActionLabel(quick.action)
          : "Commit";
  return {
    quick: {
      kind: quick.kind,
      action: quick.action,
      label,
      disabled: quick.disabled,
      reason: quick.disabled ? gitDisabledReason("quick", ctx) : null,
    },
    items: buildMenuItems(status, blocked, hasOriginRemote, noGtLabels).map((item) => {
      const gitItem: GitItem =
        item.dialogAction === "create_pr" ? "create_pr" : (item.id as GitItem);
      return {
        id: item.id,
        dialogAction: item.dialogAction,
        label: ITEM_LABEL[item.dialogAction ?? "pr"],
        disabled: item.disabled,
        reason: item.disabled ? gitDisabledReason(gitItem, ctx) : null,
      };
    }),
    isDefaultBranch,
  };
}

/** Which diff RPC a checkpoint range needs: from turn 0 the whole thread, else the turns' span. */
export function checkoutDiffRequest(ref: ThreadRef, fromTurnCount: number, toTurnCount: number) {
  return buildCheckpointDiffTargets({
    environmentId: ref.environmentId,
    threadId: ref.threadId,
    fromTurnCount,
    toTurnCount,
    ignoreWhitespace: false,
  });
}

const NO_SUMMARIES: ReadonlyArray<ThreadCheckpointSummary> = [];
const NO_SUMMARIES_ATOM = Atom.make(NO_SUMMARIES);

/** One agent's checkpoints, one per finished turn. Opening it subscribes the thread. */
export const useCheckpoints = (ref: ThreadRef | null): ReadonlyArray<ThreadCheckpointSummary> =>
  useAtomValue(
    ref === null ? NO_SUMMARIES_ATOM : environmentThreadDetails.checkpointSummariesAtom(ref),
  );

export interface CheckpointDiffView {
  readonly diff: CheckpointDiffResult | null;
  readonly error: string | null;
  readonly isPending: boolean;
}

const NO_DIFF_ATOM = Atom.make<AsyncResult.AsyncResult<CheckpointDiffResult, unknown> | null>(null);
const IDLE: CheckpointDiffView = { diff: null, error: null, isPending: false };

/** The unified diff of a checkpoint range; `range` null reads nothing. */
export function useCheckpointDiff(
  ref: ThreadRef | null,
  range: { readonly from: number; readonly to: number } | null,
): CheckpointDiffView {
  const request =
    ref === null || range === null ? null : checkoutDiffRequest(ref, range.from, range.to);
  const atom: Atom.Atom<AsyncResult.AsyncResult<CheckpointDiffResult, unknown> | null> =
    request?.fullThread != null
      ? orchestrationEnvironment.fullThreadDiff(request.fullThread)
      : request?.turn != null
        ? orchestrationEnvironment.turnDiff(request.turn)
        : NO_DIFF_ATOM;
  const result = useAtomValue(atom);
  if (result === null) return IDLE;
  return {
    diff: AsyncResult.getOrElse(result, () => null),
    error: result._tag === "Failure" ? "Não foi possível carregar o diff. Tente de novo." : null,
    isPending: result.waiting,
  };
}

const NO_PATCH_ATOM = Atom.make<AsyncResult.AsyncResult<{ readonly diff: string }, unknown> | null>(
  null,
);

/** The unified patch of the checkout's uncommitted changes; `enabled` false reads nothing. */
export function useWorkingTreeDiff(
  environmentId: EnvironmentId,
  cwd: string | null,
  enabled: boolean,
): { readonly patch: string | null; readonly error: string | null } {
  const result = useAtomValue(
    enabled && cwd !== null
      ? Atom.map(
          reviewEnvironment.diffPreview({
            environmentId,
            input: { cwd, sourceKind: "working-tree" },
          }),
          (r) =>
            AsyncResult.map(r, (preview) => ({
              diff: preview.sources.find((s) => s.kind === "working-tree")?.diff ?? "",
            })),
        )
      : NO_PATCH_ATOM,
  );
  if (result === null) return { patch: null, error: null };
  return {
    patch: AsyncResult.getOrElse(result, () => null)?.diff ?? null,
    error: result._tag === "Failure" ? "Não foi possível carregar o diff. Tente de novo." : null,
  };
}

/** A reviewer's checklist mark on one hunk. Client-only: it stages and reverts nothing. */
export type HunkMark = "ok" | "fix";

const marksKey = (scope: string) => `maestro.review.marks:${scope}`;

export function readMarks(scope: string): Record<string, HunkMark> {
  try {
    const raw = JSON.parse(sessionStorage.getItem(marksKey(scope)) ?? "{}") as unknown;
    return typeof raw === "object" && raw !== null ? (raw as Record<string, HunkMark>) : {};
  } catch {
    return {};
  }
}

export function writeMarks(scope: string, marks: Readonly<Record<string, HunkMark>>): void {
  try {
    sessionStorage.setItem(marksKey(scope), JSON.stringify(marks));
  } catch {
    // Storage full or blocked: the marks stay in memory for this view.
  }
}
