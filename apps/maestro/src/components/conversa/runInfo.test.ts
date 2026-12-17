import { describe, expect, it } from "vite-plus/test";

import { deriveRunTimes } from "./runInfo";

const at = "2026-01-01T10:00:00.000Z";
const run = (id: string, ordinal: number, status: string) => ({
  id,
  ordinal,
  status,
  startedAt: at,
  createdAt: at,
  completedAt: status === "completed" ? at : null,
});
const checkpoint = (extra = {}) => ({
  id: "cp1",
  scopeId: "sc1",
  runId: "r1",
  appRunOrdinal: 1,
  status: "ready",
  ...extra,
});
const derive = (runs: ReturnType<typeof run>[], checkpoints: object[]) =>
  deriveRunTimes({ runs, checkpoints, checkpointScopes: [] } as never).get("r1")?.rewind;

describe("deriveRunTimes rewind", () => {
  it("is the ready checkpoint when no run is active", () => {
    expect(derive([run("r1", 1, "completed")], [checkpoint()])).toEqual({
      checkpointId: "cp1",
      scopeId: "sc1",
    });
  });
  it("is null while another run is active", () => {
    expect(derive([run("r1", 1, "completed"), run("r2", 2, "running")], [checkpoint()])).toBeNull();
  });
  it("is null when the checkpoint is not ready", () => {
    expect(derive([run("r1", 1, "completed")], [checkpoint({ status: "pending" })])).toBeNull();
  });
  it("is null for a conversation-only checkpoint", () => {
    expect(
      derive([run("r1", 1, "completed")], [checkpoint({ conversationOnly: true })]),
    ).toBeNull();
  });
});
