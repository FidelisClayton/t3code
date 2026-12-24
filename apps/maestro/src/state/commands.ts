// oxlint-disable effecttsgo/crypto-random-uuid, effecttsgo/global-console, effecttsgo/global-date -- Called from UI event handlers, outside an Effect runtime.
import { errorDisplayMessage } from "@t3tools/client-runtime/errors";
import {
  type AtomCommand,
  runAtomCommand,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import {
  CommandId,
  type EnvironmentId,
  MessageId,
  type ProjectId,
  type RuntimeRequestId,
  ThreadId,
} from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import {
  type ProviderApprovalDecision,
  type ProviderUserInputAnswers,
  type RuntimeMode,
} from "@t3tools/contracts/providerPolicy";

import {
  requiresDefaultBranchConfirmation,
  type RunVcsStackedActionInput,
} from "@t3tools/client-runtime/state/vcs";
import { truncate } from "@t3tools/shared/String";

import { DEFAULT_BRANCH_NEEDS_CONFIRMATION, type GitActionName } from "./gitCopy";
import { orchestratorPrompt } from "~/lib/orchestratorPrompt";

import {
  environmentThreadShells,
  orchestrationEnvironment,
  threadEnvironment,
  vcsActionManager,
} from "./atoms";
import { ORCHESTRATOR_TAG } from "./orchestration";
import { appAtomRegistry } from "./registry";

/** What a command settles to. Callers show `error` and decide what to keep or re-enable. */
export type CommandResult<A = void> =
  | { readonly ok: true; readonly value: A }
  | { readonly ok: false; readonly error: string };

/** Where a thread lives; the same pair the route carries. */
export interface ThreadRef {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
}

// New threads ask before acting: the contracts default is full access, which never asks.
const NEW_THREAD_RUNTIME_MODE: RuntimeMode = "approval-required";
const NEW_THREAD_INTERACTION_MODE = "default";
const TITLE_MAX_LENGTH = 60;

function failureMessage(failure: unknown): string {
  return errorDisplayMessage(failure) || "Não foi possível concluir a ação. Tente de novo.";
}

async function run<W, A, E>(command: AtomCommand<W, A, E>, input: W): Promise<CommandResult<A>> {
  const result = await runAtomCommand(appAtomRegistry, command, input, { reportFailure: false });
  return result._tag === "Success"
    ? { ok: true, value: result.value }
    : { ok: false, error: failureMessage(squashAtomCommandFailure(result)) };
}

/**
 * Creates a thread in the project and sends its first message in one command; the server commits
 * both together and the send repeats after a socket loss. Resolves to the new thread's id.
 */
export function startThread(input: {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  readonly instanceId: string;
  readonly model: string;
  /** Model options such as the reasoning effort, as the server's descriptors name them. */
  readonly options?: ReadonlyArray<{ readonly id: string; readonly value: string }>;
  readonly text: string;
  /** Plain agents ask before acting; an orchestrator sets the ceiling for its sub-agents. */
  readonly runtimeMode?: RuntimeMode;
  /** Defaults to the first line of `text`. */
  readonly title?: string;
}): Promise<CommandResult<{ readonly threadId: ThreadId }>> {
  const runtimeMode = input.runtimeMode ?? NEW_THREAD_RUNTIME_MODE;
  const threadId = ThreadId.make(crypto.randomUUID());
  return run(threadEnvironment.startTurn, {
    environmentId: input.environmentId,
    input: {
      threadId,
      message: {
        messageId: MessageId.make(crypto.randomUUID()),
        role: "user",
        text: input.text,
        attachments: [],
      },
      runtimeMode,
      interactionMode: NEW_THREAD_INTERACTION_MODE,
      bootstrap: {
        createThread: {
          projectId: input.projectId,
          title:
            truncate((input.title ?? input.text).trim().split("\n")[0] ?? "", TITLE_MAX_LENGTH) ||
            "Nova conversa",
          modelSelection: {
            instanceId: ProviderInstanceId.make(input.instanceId),
            model: input.model,
            ...(input.options?.length ? { options: input.options } : {}),
          },
          runtimeMode,
          interactionMode: NEW_THREAD_INTERACTION_MODE,
          branch: null,
          worktreePath: null,
          createdAt: new Date().toISOString(),
        },
      },
    },
  }).then((result) => (result.ok ? { ok: true, value: { threadId } } : result));
}

/**
 * Starts an orchestrator: a thread whose first message tells the agent to delegate, tagged for
 * Maestro. A failed tag write is only logged; the thread is also recognized by its children.
 */
export async function startOrchestrator(input: {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  readonly instanceId: string;
  readonly model: string;
  readonly options?: ReadonlyArray<{ readonly id: string; readonly value: string }>;
  readonly runtimeMode: RuntimeMode;
  readonly goal: string;
}): Promise<CommandResult<{ readonly threadId: ThreadId }>> {
  const { goal, ...rest } = input;
  const result = await startThread({ ...rest, text: orchestratorPrompt(goal), title: goal });
  if (!result.ok) return result;
  const tagged = await run(orchestrationEnvironment.v2.dispatchCommand, {
    environmentId: input.environmentId,
    input: {
      type: "thread.tag.set",
      commandId: CommandId.make(crypto.randomUUID()),
      threadId: result.value.threadId,
      tag: ORCHESTRATOR_TAG,
      tagged: true,
    },
  });
  if (!tagged.ok) console.warn("Maestro: could not tag the orchestrator thread:", tagged.error);
  return result;
}

/** A follow-up in an existing thread: it keeps the thread's model and modes. */
export function sendMessage(
  ref: ThreadRef,
  text: string,
  dispatchMode?: "queue",
): Promise<CommandResult> {
  const thread = appAtomRegistry.get(environmentThreadShells.threadShellAtom(ref));
  if (thread === null) {
    return Promise.resolve({ ok: false, error: "Esta conversa não está mais disponível." });
  }
  return run(threadEnvironment.startTurn, {
    environmentId: ref.environmentId,
    input: {
      threadId: ref.threadId,
      message: {
        messageId: MessageId.make(crypto.randomUUID()),
        role: "user",
        text,
        attachments: [],
      },
      runtimeMode: thread.runtimeMode,
      interactionMode: thread.interactionMode,
      ...(dispatchMode ? { dispatchMode } : {}),
    },
  }).then((result) => (result.ok ? { ok: true, value: undefined } : result));
}

/** Stops the thread's active run. */
export async function interruptThread(ref: ThreadRef): Promise<CommandResult> {
  const result = await run(threadEnvironment.interruptTurn, {
    environmentId: ref.environmentId,
    input: { threadId: ref.threadId },
  });
  return result.ok ? { ok: true, value: undefined } : result;
}

/** Rewinds the thread to a checkpoint and rewrites the files on disk to that point. */
export async function rollbackToCheckpoint(
  ref: ThreadRef,
  checkpoint: { readonly checkpointId: string; readonly scopeId: string },
): Promise<CommandResult> {
  const result = await run(threadEnvironment.revertCheckpoint, {
    environmentId: ref.environmentId,
    input: { threadId: ref.threadId, ...checkpoint, restoreFiles: true },
  });
  return result.ok ? { ok: true, value: undefined } : result;
}

export async function respondToApproval(
  ref: ThreadRef,
  requestId: RuntimeRequestId,
  decision: ProviderApprovalDecision,
): Promise<CommandResult> {
  const result = await run(threadEnvironment.respondToApproval, {
    environmentId: ref.environmentId,
    input: { threadId: ref.threadId, requestId, decision },
  });
  return result.ok ? { ok: true, value: undefined } : result;
}

/** Answers every question of one request together, keyed by question id. */
export async function respondToUserInput(
  ref: ThreadRef,
  requestId: RuntimeRequestId,
  answers: ProviderUserInputAnswers,
): Promise<CommandResult> {
  const result = await run(threadEnvironment.respondToUserInput, {
    environmentId: ref.environmentId,
    input: { threadId: ref.threadId, requestId, answers },
  });
  return result.ok ? { ok: true, value: undefined } : result;
}

/** Pushing or opening a PR from the default branch asks first, unless it goes to a new feature branch. */
export const needsDefaultBranchConfirmation = (
  action: GitActionName,
  isDefaultBranch: boolean,
  featureBranch?: boolean,
): boolean => requiresDefaultBranchConfirmation(action, isDefaultBranch && featureBranch !== true);

/**
 * Commit, push or open a PR in a checkout. Pushing the default branch needs the user's
 * confirmation first (`confirmedDefaultBranch`), unless it goes to a new feature branch.
 */
export async function runGitAction(
  scope: { readonly environmentId: EnvironmentId; readonly cwd: string },
  input: Omit<RunVcsStackedActionInput, "actionId" | "onProgress"> & {
    readonly isDefaultBranch: boolean;
    readonly confirmedDefaultBranch?: boolean;
  },
): Promise<CommandResult> {
  const { isDefaultBranch, confirmedDefaultBranch, ...action } = input;
  if (
    confirmedDefaultBranch !== true &&
    needsDefaultBranchConfirmation(action.action, isDefaultBranch, action.featureBranch)
  ) {
    return { ok: false, error: DEFAULT_BRANCH_NEEDS_CONFIRMATION };
  }
  const result = await run(vcsActionManager.runStackedAction(scope), {
    ...action,
    actionId: crypto.randomUUID(),
  });
  return result.ok ? { ok: true, value: undefined } : result;
}
