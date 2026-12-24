import { errorDisplayMessage } from "@t3tools/client-runtime/errors";
import {
  type AtomCommand,
  runAtomCommand,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type {
  ForkActivityFeedInput,
  ForkApplyHunkInput,
  ForkGenerateReplyDraftInput,
  ForkListInstructionsInput,
  ForkReadInstructionInput,
  ForkScheduledTaskRunsInput,
  ForkScheduledTaskSkipNextInput,
  ForkSettingsChangesInput,
  ForkThreadCostInput,
} from "@t3tools/contracts/forkOrchestrationV2";

import { environmentPresentations, orchestrationEnvironment } from "./atoms";
import type { CommandResult } from "./commands";
import { appAtomRegistry } from "./registry";
import { waitUntil } from "./serverChecks";

const fork = orchestrationEnvironment.fork;

const CONNECT_TIMEOUT_MS = 10_000;

/** A fresh page load calls before the socket is up; wait for it, and let the call report if it never comes. */
const untilConnected = (environmentId: EnvironmentId) =>
  waitUntil(
    (onValue) =>
      appAtomRegistry.subscribe(
        environmentPresentations.connectionPhaseAtom(environmentId),
        (phase) => onValue(phase === "connected"),
        { immediate: true },
      ),
    CONNECT_TIMEOUT_MS,
    "timeout",
  ).catch(() => undefined);

async function run<A, E, I>(
  command: AtomCommand<{ environmentId: EnvironmentId; input: I }, A, E>,
  input: { environmentId: EnvironmentId; input: I },
): Promise<CommandResult<A>> {
  await untilConnected(input.environmentId);
  const result = await runAtomCommand(appAtomRegistry, command, input, { reportFailure: false });
  return result._tag === "Success"
    ? { ok: true, value: result.value }
    : {
        ok: false,
        error:
          errorDisplayMessage(squashAtomCommandFailure(result)) ||
          "Não foi possível concluir a ação. Tente de novo.",
      };
}

/** A page of recent turn items across threads (`fork.activityFeed`). */
export const loadActivityFeed = (environmentId: EnvironmentId, input: ForkActivityFeedInput) =>
  run(fork.activityFeed, { environmentId, input });

/** Drafts a reply to the thread's pending request; never sends it (`fork.generateReplyDraft`). */
export const generateReplyDraft = (
  environmentId: EnvironmentId,
  input: ForkGenerateReplyDraftInput,
) => run(fork.generateReplyDraft, { environmentId, input });

/** Skips the next run of a recurring schedule (`fork.scheduledTaskSkipNext`). */
export const skipNextScheduledRun = (
  environmentId: EnvironmentId,
  input: ForkScheduledTaskSkipNextInput,
) => run(fork.scheduledTaskSkipNext, { environmentId, input });

/** The latest runs of a schedule (`fork.scheduledTaskRuns`). */
export const loadScheduledTaskRuns = (
  environmentId: EnvironmentId,
  input: ForkScheduledTaskRunsInput,
) => run(fork.scheduledTaskRuns, { environmentId, input });

/** Stages or reverts one hunk (`fork.applyHunk`). */
export const applyHunk = (environmentId: EnvironmentId, input: ForkApplyHunkInput) =>
  run(fork.applyHunk, { environmentId, input });

/** The instruction files a thread's agent reads (`fork.listInstructions`). */
export const listInstructions = (environmentId: EnvironmentId, input: ForkListInstructionsInput) =>
  run(fork.listInstructions, { environmentId, input });

/** One instruction file from the last scan (`fork.readInstruction`). */
export const readInstruction = (environmentId: EnvironmentId, input: ForkReadInstructionInput) =>
  run(fork.readInstruction, { environmentId, input });

/** Recent settings changes, newest first (`fork.settingsChanges`). */
export const loadSettingsChanges = (
  environmentId: EnvironmentId,
  input: ForkSettingsChangesInput,
) => run(fork.settingsChanges, { environmentId, input });

/** Tokens and USD per model for one thread, from the provider transcripts (`fork.threadCost`). */
export const loadThreadCost = (environmentId: EnvironmentId, input: ForkThreadCostInput) =>
  run(fork.threadCost, { environmentId, input });
