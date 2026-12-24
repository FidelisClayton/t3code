// oxlint-disable effecttsgo/global-date -- Builds local-time fixtures, outside an Effect runtime.
import { ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it } from "vite-plus/test";

import { filterByThread, groupByDay, toActivityEntry } from "./activityLog";

const feedItem = (over: Record<string, unknown>) =>
  toActivityEntry({
    id: "i",
    threadId: ThreadId.make("t1"),
    threadTitle: "T1",
    projectId: ProjectId.make("p"),
    type: "command_execution",
    status: "completed",
    updatedAt: "2026-12-17T10:00:00.000Z",
    summary: "",
    ...over,
  });

describe("toActivityEntry", () => {
  it("words each item from its type, tool name and summary", () => {
    const entries = [
      feedItem({ summary: "vp test" }),
      feedItem({ type: "file_change", summary: "a.ts" }),
      feedItem({ type: "dynamic_tool", toolName: "Read", summary: "b.ts" }),
      feedItem({ type: "dynamic_tool", toolName: "mcp__x__do", summary: "" }),
      feedItem({ type: "subagent", summary: "Investigar" }),
    ];
    expect(entries.map((e) => [e.kind, e.verb, e.arg])).toEqual([
      ["comandos", "Rodou", "vp test"],
      ["edicoes", "Editou", "a.ts"],
      ["ferramentas", "Leu", "b.ts"],
      ["ferramentas", "Usou mcp__x__do", undefined],
      ["ferramentas", "Delegou a um subagente", undefined],
    ]);
  });

  it("flags failed items", () => {
    expect(feedItem({ status: "failed" }).failed).toBe(true);
    expect(feedItem({}).failed).toBe(false);
  });
});

describe("filterByThread and groupByDay", () => {
  const a = feedItem({ id: "a" });
  const b = feedItem({ id: "b", threadId: ThreadId.make("t2"), updatedAt: "2026-12-10T10:00:00Z" });

  it("filters by thread id", () => {
    expect(filterByThread([a, b], "t2").map((e) => e.key)).toEqual(["b"]);
    expect(filterByThread([a, b], null)).toHaveLength(2);
  });

  it("groups under Hoje, Ontem or the date, keeping order", () => {
    const now = new Date("2026-12-17T15:00:00").getTime();
    const groups = groupByDay([a, b], now);
    expect(groups.map((g) => [g.label, g.entries.length])).toEqual([
      ["Hoje", 1],
      ["10 de dezembro", 1],
    ]);
  });
});
