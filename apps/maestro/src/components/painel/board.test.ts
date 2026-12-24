import type { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it } from "vite-plus/test";

import type { AgentView, ProjectView } from "~/state/projects";
import { boardColumns, stepText } from "./board";

const agent = (id: string, status: AgentView["status"], at: string): AgentView => ({
  environmentId: "e" as EnvironmentId,
  id: id as ThreadId,
  projectId: "p" as ProjectId,
  title: id,
  status,
  now: "",
  nowSource: "computed",
  nowAt: null,
  lastRunAt: null,
  latestActivityAt: at,
  model: "m",
  planProgress: null,
});

describe("boardColumns", () => {
  it("groups by status, newest first, and folds idle into done", () => {
    const view = {
      project: { title: "P" },
      agents: [
        agent("a", "working", "2026-12-09T10:00:00Z"),
        agent("b", "working", "2026-12-09T11:00:00Z"),
        agent("c", "idle", "2026-12-09T12:00:00Z"),
        agent("d", "waiting", "2026-12-09T09:00:00Z"),
      ],
    } as unknown as ProjectView;
    const columns = boardColumns([view]);
    expect(columns.map((c) => c.cards.map((card) => card.agent.id))).toEqual([
      ["d"],
      ["b", "a"],
      [],
      ["c"],
    ]);
  });
});

describe("stepText", () => {
  it("counts the step in progress and hides without a list", () => {
    expect(stepText({ completed: 3, total: 6, current: null })).toBe("etapa 4 de 6");
    expect(stepText({ completed: 6, total: 6, current: null })).toBe("etapa 6 de 6");
    expect(stepText(null)).toBeNull();
  });
});
