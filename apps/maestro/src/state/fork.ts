import { errorDisplayMessage } from "@t3tools/client-runtime/errors";
import {
  type AtomCommand,
  runAtomCommand,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts";
import type {
  ForkActivityFeedInput,
  ForkApplyHunkInput,
  ForkGenerateReplyDraftInput,
  ForkListInstructionsInput,
  ForkReadInstructionInput,
  ForkScheduledTaskRunsInput,
  ForkScheduledTaskSkipNextInput,
  ForkSettingsChangesInput,
} from "@t3tools/contracts";

import { orchestrationEnvironment } from "./atoms";
import type { CommandResult } from "./commands";
import { appAtomRegistry } from "./registry";

const fork = orchestrationEnvironment.fork;

async function run<W, A, E>(command: AtomCommand<W, A, E>, input: W): Promise<CommandResult<A>> {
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
