import { describe, expect, it } from "vite-plus/test";
import * as Exit from "effect/Exit";
import * as Schema from "effect/Schema";

import { FORK_ORCHESTRATION_V2_WS_METHODS, ForkActivityFeedResult } from "./forkOrchestrationV2.ts";
import { WsRpcGroup } from "./rpc.ts";

const decoders = new Map(
  (["activityFeed", "scheduledTaskRuns", "settingsChanges", "applyHunk"] as const).map((method) => {
    const request = WsRpcGroup.requests.get(FORK_ORCHESTRATION_V2_WS_METHODS[method]);
    if (request === undefined) throw new Error(`${method} is not registered`);
    return [method, Schema.decodeUnknownExit(request.payloadSchema)] as const;
  }),
);
const isValid = (
  method: "activityFeed" | "scheduledTaskRuns" | "settingsChanges" | "applyHunk",
  input: unknown,
) => Exit.isSuccess(decoders.get(method)!(input));

describe("fork WebSocket RPC contracts", () => {
  it("bounds Markdown reference IDs at the read RPC boundary", () => {
    const request = WsRpcGroup.requests.get(FORK_ORCHESTRATION_V2_WS_METHODS.getMarkdownReference);
    if (request === undefined) throw new Error("getMarkdownReference is not registered");
    const decode = Schema.decodeUnknownExit(request.payloadSchema);
    expect(Exit.isSuccess(decode({ threadId: "thread-1", id: "linear/E-406" }))).toBe(true);
    for (const id of ["linear/a/b", "linear/E-406\n", "linear/" + "a".repeat(65)]) {
      expect(Exit.isFailure(decode({ threadId: "thread-1", id }))).toBe(true);
    }
  });

  it("caps the page and reply sizes of the Phase 2 RPCs", () => {
    expect(isValid("activityFeed", { limit: 100 })).toBe(true);
    expect(isValid("activityFeed", { limit: 101 })).toBe(false);
    expect(isValid("scheduledTaskRuns", { taskId: "task-1", limit: 51 })).toBe(false);
    expect(isValid("settingsChanges", { limit: 200 })).toBe(true);
    expect(isValid("settingsChanges", { limit: 201 })).toBe(false);
    expect(isValid("applyHunk", { cwd: "/repo", patch: "x", mode: "discard" })).toBe(false);
    expect(isValid("applyHunk", { cwd: "/repo", patch: "x", mode: "stage" })).toBe(true);
  });

  it("caps the failure text of a feed row", () => {
    const decode = Schema.decodeUnknownExit(ForkActivityFeedResult);
    const row = (failure: string) => ({
      items: [
        {
          id: "a",
          threadId: "t",
          threadTitle: "T",
          projectId: null,
          type: "command_execution",
          status: "failed",
          updatedAt: "2026-12-10T10:00:00.000Z",
          summary: "make",
          failure,
        },
      ],
    });
    expect(Exit.isSuccess(decode(row("x".repeat(200))))).toBe(true);
    expect(Exit.isFailure(decode(row("x".repeat(201))))).toBe(true);
  });
});
