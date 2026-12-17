import * as Schema from "effect/Schema";
import * as Rpc from "effect/rpc/Rpc";

import { EnvironmentAuthorizationError } from "./auth.ts";
import {
  IsoDateTime,
  NonNegativeInt,
  ProjectId,
  RunId,
  ScheduledTaskId,
  ThreadId,
  TrimmedNonEmptyString,
} from "./baseSchemas.ts";
import { OrchestrationV2GetThreadProjectionError } from "./orchestrationV2.ts";

export const FORK_ORCHESTRATION_V2_WS_METHODS = {
  getMarkdownReference: "orchestration.getMarkdownReference",
  getCreatedThreads: "orchestration.getCreatedThreads",
  activityFeed: "fork.activityFeed",
  generateReplyDraft: "fork.generateReplyDraft",
  scheduledTaskSkipNext: "fork.scheduledTaskSkipNext",
  scheduledTaskRuns: "fork.scheduledTaskRuns",
  applyHunk: "fork.applyHunk",
  listInstructions: "fork.listInstructions",
  readInstruction: "fork.readInstruction",
  settingsChanges: "fork.settingsChanges",
  threadCost: "fork.threadCost",
} as const;

const MarkdownReferenceId = Schema.String.check(
  Schema.isPattern(/^[a-z][a-z0-9-]{0,63}\/[A-Za-z0-9][A-Za-z0-9._-]{0,63}(?![\s\S])/),
);

export const MarkdownReferenceDefinition = Schema.Struct({
  id: MarkdownReferenceId,
  title: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(256)),
  summary: Schema.optional(Schema.String.check(Schema.isMaxLength(1024))),
  body: Schema.String.check(Schema.isPattern(/\S/), Schema.isMaxLength(32768)),
});
export type MarkdownReferenceDefinition = typeof MarkdownReferenceDefinition.Type;

export const OrchestrationV2GetMarkdownReferenceInput = Schema.Struct({
  threadId: ThreadId,
  id: MarkdownReferenceId,
});
export type OrchestrationV2GetMarkdownReferenceInput =
  typeof OrchestrationV2GetMarkdownReferenceInput.Type;

export const OrchestrationV2GetMarkdownReferenceResult = Schema.Struct({
  reference: Schema.NullOr(MarkdownReferenceDefinition),
});
export type OrchestrationV2GetMarkdownReferenceResult =
  typeof OrchestrationV2GetMarkdownReferenceResult.Type;

export const OrchestrationV2GetCreatedThreadsInput = Schema.Struct({
  threadId: ThreadId,
});
export type OrchestrationV2GetCreatedThreadsInput =
  typeof OrchestrationV2GetCreatedThreadsInput.Type;

export const OrchestrationV2GetCreatedThreadsResult = Schema.Struct({
  threads: Schema.Array(Schema.Struct({ threadId: ThreadId, runId: Schema.NullOr(RunId) })),
});
export type OrchestrationV2GetCreatedThreadsResult =
  typeof OrchestrationV2GetCreatedThreadsResult.Type;

export class ForkActivityFeedError extends Schema.TaggedError<ForkActivityFeedError>()(
  "ForkActivityFeedError",
  {
    message: Schema.String,
  },
) {}
export class ForkReplyDraftError extends Schema.TaggedError<ForkReplyDraftError>()(
  "ForkReplyDraftError",
  {
    message: Schema.String,
  },
) {}
export class ForkScheduledTaskExtrasError extends Schema.TaggedError<ForkScheduledTaskExtrasError>()(
  "ForkScheduledTaskExtrasError",
  {
    message: Schema.String,
  },
) {}
/** `message` carries git's own output. */
export class ForkHunkApplyError extends Schema.TaggedError<ForkHunkApplyError>()(
  "ForkHunkApplyError",
  {
    message: Schema.String,
  },
) {}
export class ForkInstructionsError extends Schema.TaggedError<ForkInstructionsError>()(
  "ForkInstructionsError",
  {
    message: Schema.String,
  },
) {}
export class ForkSettingsHistoryError extends Schema.TaggedError<ForkSettingsHistoryError>()(
  "ForkSettingsHistoryError",
  {
    message: Schema.String,
  },
) {}

export class ForkThreadCostError extends Schema.TaggedError<ForkThreadCostError>()(
  "ForkThreadCostError",
  {
    message: Schema.String,
  },
) {}

export const FORK_NOT_IMPLEMENTED_MESSAGE = "Not implemented";

export const ActivityFeedCursor = Schema.Struct({ updatedAt: IsoDateTime, id: Schema.String });
export const ForkActivityFeedInput = Schema.Struct({
  projectId: Schema.optional(ProjectId),
  kinds: Schema.optional(Schema.Array(Schema.String).check(Schema.isMaxLength(32))),
  before: Schema.optional(ActivityFeedCursor),
  limit: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 100 })),
});
export type ForkActivityFeedInput = typeof ForkActivityFeedInput.Type;
export const ForkActivityFeedResult = Schema.Struct({
  items: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      threadId: ThreadId,
      threadTitle: Schema.String,
      projectId: Schema.NullOr(ProjectId),
      type: Schema.String,
      toolName: Schema.optional(Schema.String),
      status: Schema.String,
      updatedAt: IsoDateTime,
      summary: Schema.String,
      additions: Schema.optional(NonNegativeInt),
      deletions: Schema.optional(NonNegativeInt),
      durationMs: Schema.optional(NonNegativeInt),
      /** Last output line of a failed call, at most 200 characters. */
      failure: Schema.optional(Schema.String.check(Schema.isMaxLength(200))),
    }),
  ),
  next: Schema.optional(ActivityFeedCursor),
});
export type ForkActivityFeedResult = typeof ForkActivityFeedResult.Type;

export const ForkGenerateReplyDraftInput = Schema.Struct({ threadId: ThreadId });
export type ForkGenerateReplyDraftInput = typeof ForkGenerateReplyDraftInput.Type;
export const ForkGenerateReplyDraftResult = Schema.Struct({ text: Schema.String });
export type ForkGenerateReplyDraftResult = typeof ForkGenerateReplyDraftResult.Type;

export const ForkScheduledTaskSkipNextInput = Schema.Struct({ taskId: ScheduledTaskId });
export type ForkScheduledTaskSkipNextInput = typeof ForkScheduledTaskSkipNextInput.Type;
export const ForkScheduledTaskSkipNextResult = Schema.Struct({ nextRunAt: IsoDateTime });
export type ForkScheduledTaskSkipNextResult = typeof ForkScheduledTaskSkipNextResult.Type;

export const ForkScheduledTaskRunsInput = Schema.Struct({
  taskId: ScheduledTaskId,
  limit: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 50 })),
});
export type ForkScheduledTaskRunsInput = typeof ForkScheduledTaskRunsInput.Type;
export const ForkScheduledTaskRunsResult = Schema.Struct({
  runs: Schema.Array(
    Schema.Struct({
      startedAt: IsoDateTime,
      threadId: Schema.optional(ThreadId),
      outcome: Schema.String,
      error: Schema.optional(Schema.String),
      finishedAt: Schema.optional(IsoDateTime),
    }),
  ),
});
export type ForkScheduledTaskRunsResult = typeof ForkScheduledTaskRunsResult.Type;

export const ForkApplyHunkInput = Schema.Struct({
  cwd: TrimmedNonEmptyString,
  patch: Schema.String.check(Schema.isMinLength(1)),
  mode: Schema.Literals(["stage", "revert"]),
});
export type ForkApplyHunkInput = typeof ForkApplyHunkInput.Type;
export const ForkApplyHunkResult = Schema.Struct({ ok: Schema.Literal(true) });
export type ForkApplyHunkResult = typeof ForkApplyHunkResult.Type;

export const ForkListInstructionsInput = Schema.Struct({ threadId: ThreadId });
export type ForkListInstructionsInput = typeof ForkListInstructionsInput.Type;
export const ForkListInstructionsResult = Schema.Struct({
  files: Schema.Array(
    Schema.Struct({
      path: Schema.String,
      scope: Schema.Literals(["user", "repo", "folder"]),
      sizeBytes: NonNegativeInt,
      mtimeMs: Schema.Number,
    }),
  ),
});
export type ForkListInstructionsResult = typeof ForkListInstructionsResult.Type;

export const ForkReadInstructionInput = Schema.Struct({
  threadId: ThreadId,
  path: TrimmedNonEmptyString,
});
export type ForkReadInstructionInput = typeof ForkReadInstructionInput.Type;
export const ForkReadInstructionResult = Schema.Struct({
  content: Schema.String.check(Schema.isMaxLength(262_144)),
  truncated: Schema.Boolean,
});
export type ForkReadInstructionResult = typeof ForkReadInstructionResult.Type;

export const ForkSettingsChangesInput = Schema.Struct({
  limit: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 200 })),
});
export type ForkSettingsChangesInput = typeof ForkSettingsChangesInput.Type;
export const ForkSettingsChangesResult = Schema.Struct({
  changes: Schema.Array(
    Schema.Struct({
      at: IsoDateTime,
      sessionId: Schema.optional(Schema.String),
      subject: Schema.optional(Schema.String),
      key: Schema.String,
      oldValue: Schema.Unknown,
      newValue: Schema.Unknown,
    }),
  ),
});
export type ForkSettingsChangesResult = typeof ForkSettingsChangesResult.Type;

export const ForkThreadCostInput = Schema.Struct({ threadId: ThreadId });
export type ForkThreadCostInput = typeof ForkThreadCostInput.Type;
export const ForkThreadCostResult = Schema.Struct({
  models: Schema.Array(
    Schema.Struct({
      provider: Schema.String,
      model: Schema.String,
      inputTokens: NonNegativeInt,
      outputTokens: NonNegativeInt,
      cacheReadTokens: NonNegativeInt,
      cacheWriteTokens: NonNegativeInt,
      /** Absent when any of the model's usage has no rate, so a client never shows it as $0. */
      costUsd: Schema.optional(Schema.Number),
    }),
  ),
  /** Providers whose transcripts are not mapped to a thread's usage. */
  unmappedProviders: Schema.Array(Schema.String),
  /** Providers of this thread whose usage history the user has not allowed T3 to read. */
  usageAccessNeeded: Schema.optional(Schema.Array(Schema.String)),
});
export type ForkThreadCostResult = typeof ForkThreadCostResult.Type;

const ForkOrchestrationV2RpcSchemas = {
  getMarkdownReference: {
    input: OrchestrationV2GetMarkdownReferenceInput,
    output: OrchestrationV2GetMarkdownReferenceResult,
  },
  getCreatedThreads: {
    input: OrchestrationV2GetCreatedThreadsInput,
    output: OrchestrationV2GetCreatedThreadsResult,
  },
  activityFeed: { input: ForkActivityFeedInput, output: ForkActivityFeedResult },
  generateReplyDraft: { input: ForkGenerateReplyDraftInput, output: ForkGenerateReplyDraftResult },
  scheduledTaskSkipNext: {
    input: ForkScheduledTaskSkipNextInput,
    output: ForkScheduledTaskSkipNextResult,
  },
  scheduledTaskRuns: { input: ForkScheduledTaskRunsInput, output: ForkScheduledTaskRunsResult },
  applyHunk: { input: ForkApplyHunkInput, output: ForkApplyHunkResult },
  listInstructions: { input: ForkListInstructionsInput, output: ForkListInstructionsResult },
  readInstruction: { input: ForkReadInstructionInput, output: ForkReadInstructionResult },
  settingsChanges: { input: ForkSettingsChangesInput, output: ForkSettingsChangesResult },
  threadCost: { input: ForkThreadCostInput, output: ForkThreadCostResult },
} as const;

const WsOrchestrationV2GetMarkdownReferenceRpc = Rpc.make(
  FORK_ORCHESTRATION_V2_WS_METHODS.getMarkdownReference,
  {
    payload: ForkOrchestrationV2RpcSchemas.getMarkdownReference.input,
    success: ForkOrchestrationV2RpcSchemas.getMarkdownReference.output,
    error: Schema.Union([OrchestrationV2GetThreadProjectionError, EnvironmentAuthorizationError]),
  },
);

const WsOrchestrationV2GetCreatedThreadsRpc = Rpc.make(
  FORK_ORCHESTRATION_V2_WS_METHODS.getCreatedThreads,
  {
    payload: ForkOrchestrationV2RpcSchemas.getCreatedThreads.input,
    success: ForkOrchestrationV2RpcSchemas.getCreatedThreads.output,
    error: Schema.Union([OrchestrationV2GetThreadProjectionError, EnvironmentAuthorizationError]),
  },
);

const WsForkActivityFeedRpc = Rpc.make(FORK_ORCHESTRATION_V2_WS_METHODS.activityFeed, {
  payload: ForkOrchestrationV2RpcSchemas.activityFeed.input,
  success: ForkOrchestrationV2RpcSchemas.activityFeed.output,
  error: Schema.Union([ForkActivityFeedError, EnvironmentAuthorizationError]),
});

const WsForkGenerateReplyDraftRpc = Rpc.make(FORK_ORCHESTRATION_V2_WS_METHODS.generateReplyDraft, {
  payload: ForkOrchestrationV2RpcSchemas.generateReplyDraft.input,
  success: ForkOrchestrationV2RpcSchemas.generateReplyDraft.output,
  error: Schema.Union([ForkReplyDraftError, EnvironmentAuthorizationError]),
});

const WsForkScheduledTaskSkipNextRpc = Rpc.make(
  FORK_ORCHESTRATION_V2_WS_METHODS.scheduledTaskSkipNext,
  {
    payload: ForkOrchestrationV2RpcSchemas.scheduledTaskSkipNext.input,
    success: ForkOrchestrationV2RpcSchemas.scheduledTaskSkipNext.output,
    error: Schema.Union([ForkScheduledTaskExtrasError, EnvironmentAuthorizationError]),
  },
);

const WsForkScheduledTaskRunsRpc = Rpc.make(FORK_ORCHESTRATION_V2_WS_METHODS.scheduledTaskRuns, {
  payload: ForkOrchestrationV2RpcSchemas.scheduledTaskRuns.input,
  success: ForkOrchestrationV2RpcSchemas.scheduledTaskRuns.output,
  error: Schema.Union([ForkScheduledTaskExtrasError, EnvironmentAuthorizationError]),
});

const WsForkApplyHunkRpc = Rpc.make(FORK_ORCHESTRATION_V2_WS_METHODS.applyHunk, {
  payload: ForkOrchestrationV2RpcSchemas.applyHunk.input,
  success: ForkOrchestrationV2RpcSchemas.applyHunk.output,
  error: Schema.Union([ForkHunkApplyError, EnvironmentAuthorizationError]),
});

const WsForkListInstructionsRpc = Rpc.make(FORK_ORCHESTRATION_V2_WS_METHODS.listInstructions, {
  payload: ForkOrchestrationV2RpcSchemas.listInstructions.input,
  success: ForkOrchestrationV2RpcSchemas.listInstructions.output,
  error: Schema.Union([ForkInstructionsError, EnvironmentAuthorizationError]),
});

const WsForkReadInstructionRpc = Rpc.make(FORK_ORCHESTRATION_V2_WS_METHODS.readInstruction, {
  payload: ForkOrchestrationV2RpcSchemas.readInstruction.input,
  success: ForkOrchestrationV2RpcSchemas.readInstruction.output,
  error: Schema.Union([ForkInstructionsError, EnvironmentAuthorizationError]),
});

const WsForkSettingsChangesRpc = Rpc.make(FORK_ORCHESTRATION_V2_WS_METHODS.settingsChanges, {
  payload: ForkOrchestrationV2RpcSchemas.settingsChanges.input,
  success: ForkOrchestrationV2RpcSchemas.settingsChanges.output,
  error: Schema.Union([ForkSettingsHistoryError, EnvironmentAuthorizationError]),
});

const WsForkThreadCostRpc = Rpc.make(FORK_ORCHESTRATION_V2_WS_METHODS.threadCost, {
  payload: ForkOrchestrationV2RpcSchemas.threadCost.input,
  success: ForkOrchestrationV2RpcSchemas.threadCost.output,
  error: Schema.Union([ForkThreadCostError, EnvironmentAuthorizationError]),
});

export const ForkOrchestrationV2Rpcs = [
  WsOrchestrationV2GetMarkdownReferenceRpc,
  WsOrchestrationV2GetCreatedThreadsRpc,
  WsForkActivityFeedRpc,
  WsForkGenerateReplyDraftRpc,
  WsForkScheduledTaskSkipNextRpc,
  WsForkScheduledTaskRunsRpc,
  WsForkApplyHunkRpc,
  WsForkListInstructionsRpc,
  WsForkReadInstructionRpc,
  WsForkSettingsChangesRpc,
  WsForkThreadCostRpc,
] as const;
