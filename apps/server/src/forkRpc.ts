import { AuthOrchestrationOperateScope, AuthOrchestrationReadScope } from "@t3tools/contracts/auth";
import {
  FORK_ORCHESTRATION_V2_WS_METHODS,
  type ForkActivityFeedInput,
  type ForkApplyHunkInput,
  type ForkGenerateReplyDraftInput,
  type ForkListInstructionsInput,
  type ForkReadInstructionInput,
  type ForkScheduledTaskRunsInput,
  type ForkScheduledTaskSkipNextInput,
  type ForkSettingsChangesInput,
  type ForkThreadCostInput,
  type OrchestrationV2GetCreatedThreadsInput,
  type OrchestrationV2GetMarkdownReferenceInput,
} from "@t3tools/contracts/forkOrchestrationV2";
import { OrchestrationV2GetThreadProjectionError } from "@t3tools/contracts/orchestrationV2";
import * as Effect from "effect/Effect";

import * as ActivityFeed from "./fork/ActivityFeed.ts";
import * as HunkApply from "./fork/HunkApply.ts";
import * as Instructions from "./fork/Instructions.ts";
import * as ReplyDraft from "./fork/ReplyDraft.ts";
import * as ScheduledTaskExtras from "./fork/ScheduledTaskExtras.ts";
import * as SettingsHistory from "./fork/SettingsHistory.ts";
import * as ThreadCost from "./fork/ThreadCost.ts";
import * as UsageService from "./usage/UsageService.ts";
import * as ForkThreadQueries from "./orchestration-v2/ForkThreadQueries.ts";
import type { ThreadManagementServiceShape } from "./orchestration-v2/ThreadManagementService.ts";

// Literal `as const` objects keep the exhaustiveness checks on the upstream registries.
export const FORK_RPC_REQUIRED_SCOPES = {
  [FORK_ORCHESTRATION_V2_WS_METHODS.getMarkdownReference]: AuthOrchestrationReadScope,
  [FORK_ORCHESTRATION_V2_WS_METHODS.getCreatedThreads]: AuthOrchestrationReadScope,
  [FORK_ORCHESTRATION_V2_WS_METHODS.activityFeed]: AuthOrchestrationReadScope,
  // Drafting runs the text-generation model, as writing a review guide does.
  [FORK_ORCHESTRATION_V2_WS_METHODS.generateReplyDraft]: AuthOrchestrationOperateScope,
  [FORK_ORCHESTRATION_V2_WS_METHODS.scheduledTaskRuns]: AuthOrchestrationReadScope,
  [FORK_ORCHESTRATION_V2_WS_METHODS.listInstructions]: AuthOrchestrationReadScope,
  [FORK_ORCHESTRATION_V2_WS_METHODS.readInstruction]: AuthOrchestrationReadScope,
  [FORK_ORCHESTRATION_V2_WS_METHODS.settingsChanges]: AuthOrchestrationReadScope,
  [FORK_ORCHESTRATION_V2_WS_METHODS.threadCost]: AuthOrchestrationReadScope,
} as const;

export const FORK_RPC_AGGREGATES = {
  [FORK_ORCHESTRATION_V2_WS_METHODS.getMarkdownReference]: "orchestration",
  [FORK_ORCHESTRATION_V2_WS_METHODS.getCreatedThreads]: "orchestration",
  [FORK_ORCHESTRATION_V2_WS_METHODS.activityFeed]: "orchestration",
  [FORK_ORCHESTRATION_V2_WS_METHODS.generateReplyDraft]: "orchestration",
  [FORK_ORCHESTRATION_V2_WS_METHODS.scheduledTaskSkipNext]: "orchestration",
  [FORK_ORCHESTRATION_V2_WS_METHODS.scheduledTaskRuns]: "orchestration",
  [FORK_ORCHESTRATION_V2_WS_METHODS.applyHunk]: "orchestration",
  [FORK_ORCHESTRATION_V2_WS_METHODS.listInstructions]: "orchestration",
  [FORK_ORCHESTRATION_V2_WS_METHODS.readInstruction]: "orchestration",
  [FORK_ORCHESTRATION_V2_WS_METHODS.settingsChanges]: "orchestration",
  [FORK_ORCHESTRATION_V2_WS_METHODS.threadCost]: "orchestration",
} as const;

export const makeForkWsHandlers = Effect.fn("forkRpc.makeForkWsHandlers")(function* (
  threadManagement: ThreadManagementServiceShape,
) {
  const activityFeed = yield* ActivityFeed.ActivityFeed;
  const replyDraft = yield* ReplyDraft.ReplyDraft;
  const scheduledTaskExtras = yield* ScheduledTaskExtras.ScheduledTaskExtras;
  const hunkApply = yield* HunkApply.HunkApply;
  const instructions = yield* Instructions.Instructions;
  const settingsHistory = yield* SettingsHistory.SettingsHistory;
  const threadCost = yield* ThreadCost.ThreadCost;
  const usage = yield* UsageService.UsageService;
  return {
    [FORK_ORCHESTRATION_V2_WS_METHODS.getMarkdownReference]: (
      input: OrchestrationV2GetMarkdownReferenceInput,
    ) =>
      ForkThreadQueries.getMarkdownReference(threadManagement, input).pipe(
        Effect.mapError(
          (cause) =>
            new OrchestrationV2GetThreadProjectionError({
              threadId: input.threadId,
              message: "Failed to load Markdown reference",
              cause,
            }),
        ),
      ),
    [FORK_ORCHESTRATION_V2_WS_METHODS.getCreatedThreads]: (
      input: OrchestrationV2GetCreatedThreadsInput,
    ) =>
      ForkThreadQueries.getCreatedThreads(threadManagement, input).pipe(
        Effect.mapError(
          (cause) =>
            new OrchestrationV2GetThreadProjectionError({
              threadId: input.threadId,
              message: "Failed to load created threads",
              cause,
            }),
        ),
      ),
    [FORK_ORCHESTRATION_V2_WS_METHODS.activityFeed]: (input: ForkActivityFeedInput) =>
      activityFeed.list(input),
    [FORK_ORCHESTRATION_V2_WS_METHODS.generateReplyDraft]: (input: ForkGenerateReplyDraftInput) =>
      replyDraft.generate(input),
    [FORK_ORCHESTRATION_V2_WS_METHODS.scheduledTaskSkipNext]: (
      input: ForkScheduledTaskSkipNextInput,
    ) => scheduledTaskExtras.skipNext(input),
    [FORK_ORCHESTRATION_V2_WS_METHODS.scheduledTaskRuns]: (input: ForkScheduledTaskRunsInput) =>
      scheduledTaskExtras.runs(input),
    [FORK_ORCHESTRATION_V2_WS_METHODS.applyHunk]: (input: ForkApplyHunkInput) =>
      hunkApply.apply(input),
    [FORK_ORCHESTRATION_V2_WS_METHODS.listInstructions]: (input: ForkListInstructionsInput) =>
      instructions.list(input),
    [FORK_ORCHESTRATION_V2_WS_METHODS.readInstruction]: (input: ForkReadInstructionInput) =>
      instructions.read(input),
    [FORK_ORCHESTRATION_V2_WS_METHODS.settingsChanges]: (input: ForkSettingsChangesInput) =>
      settingsHistory.list(input),
    [FORK_ORCHESTRATION_V2_WS_METHODS.threadCost]: (input: ForkThreadCostInput) =>
      threadCost.get(input).pipe(Effect.provideService(UsageService.UsageService, usage)),
  } as const;
});
