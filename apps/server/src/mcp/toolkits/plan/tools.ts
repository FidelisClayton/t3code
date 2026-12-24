import {
  ORCHESTRATION_V2_PLAN_MAX_STEPS,
  OrchestrationV2PlanStep,
  OrchestrationV2PlanStepHierarchyCheck,
} from "@t3tools/contracts/orchestrationV2";
import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import * as Struct from "effect/Struct";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Schema from "effect/Schema";
import * as McpSchema from "effect/ai/McpSchema";
import * as Tool from "effect/ai/Tool";
import * as Toolkit from "effect/ai/Toolkit";

import * as ThreadManagementService from "../../../orchestration-v2/ThreadManagementService.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";

const T3_PLAN_UPDATE_TOOL_NAME = "t3_plan_update";

// It records progress on the caller's own thread only, so read-only sandboxes and plan mode may use it.
const PlanUpdateTool = Tool.make(T3_PLAN_UPDATE_TOOL_NAME, {
  description:
    "Record progress on a plan of 3+ steps. Call it at the start with every step, and again when a step starts or finishes; send the whole list each time. Use the plan's unit ids (U1, U2) as step ids. For substeps, set parentId to another step id in the same list; keep ids unique and parent links acyclic. Omit parentId for top-level steps. When a step goes to a `delegate_task` child, pass that call's child thread id (`childThreadId`, or `remoteChild.threadId` for a remote child) as the step's `assignee`, and repeat `assignee` on every later call for that step. Pass `source` when the plan lives in a file with a URL. Codex uses `update_plan` instead. Native subagents do not call it; a `delegate_task` child records its own plan in its own thread.",
  parameters: Schema.Struct({
    steps: Schema.Array(
      Schema.Struct(
        Struct.pick(OrchestrationV2PlanStep.fields, [
          "id",
          "text",
          "status",
          "assignee",
          "parentId",
        ]),
      ),
    ).check(
      Schema.isMinLength(1),
      Schema.isMaxLength(ORCHESTRATION_V2_PLAN_MAX_STEPS),
      OrchestrationV2PlanStepHierarchyCheck,
    ),
    source: Schema.optional(Schema.Struct({ title: Schema.String, url: Schema.String })),
  }),
  success: Schema.Struct({ steps: Schema.Number }),
  failure: OrchestratorMcpFailure,
  failureMode: "return",
  dependencies: [
    McpInvocationContext.McpInvocationContext,
    SecureRandom.SecureRandom,
    ThreadManagementService.ThreadManagementService,
  ],
})
  .annotate(Tool.Title, "Update plan progress")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients);

export const PlanToolkit = Toolkit.make(PlanUpdateTool);
