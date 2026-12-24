import { FORK_ORCHESTRATION_V2_WS_METHODS } from "@t3tools/contracts/forkOrchestrationV2";
import type * as Atom from "effect/reactivity/Atom";

import type { EnvironmentRegistry } from "../connection/registry.ts";
import { createEnvironmentRpcCommand } from "./runtime.ts";

const methods = FORK_ORCHESTRATION_V2_WS_METHODS;

/**
 * The Phase 2 fork RPCs as commands, so a caller awaits one answer per call: pages, drafts and
 * file reads are on demand and the app keeps its own cache.
 */
export function createForkEnvironmentAtoms<R, E>(
  runtime: Atom.AtomRuntime<EnvironmentRegistry | R, E>,
) {
  return {
    activityFeed: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:fork:activity-feed",
      tag: methods.activityFeed,
    }),
    generateReplyDraft: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:fork:generate-reply-draft",
      tag: methods.generateReplyDraft,
    }),
    scheduledTaskSkipNext: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:fork:scheduled-task-skip-next",
      tag: methods.scheduledTaskSkipNext,
    }),
    scheduledTaskRuns: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:fork:scheduled-task-runs",
      tag: methods.scheduledTaskRuns,
    }),
    applyHunk: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:fork:apply-hunk",
      tag: methods.applyHunk,
    }),
    listInstructions: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:fork:list-instructions",
      tag: methods.listInstructions,
    }),
    readInstruction: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:fork:read-instruction",
      tag: methods.readInstruction,
    }),
    settingsChanges: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:fork:settings-changes",
      tag: methods.settingsChanges,
    }),
    threadCost: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:fork:thread-cost",
      tag: methods.threadCost,
    }),
  };
}
