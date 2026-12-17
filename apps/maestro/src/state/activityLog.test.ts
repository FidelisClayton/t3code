// oxlint-disable effecttsgo/global-date -- Builds local-time fixtures, outside an Effect runtime.
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";

import {
  countByKind,
  extractActivity,
  filterActivity,
  groupByDay,
  sortActivity,
  threadValue,
} from "./activityLog";
import type { TimelineRow } from "./thread";

const thread = { environmentId: EnvironmentId.make("env"), id: ThreadId.make("t1"), title: "T1" };
const utc = (iso: string) => DateTime.makeUnsafe(iso);
const row = (item: Record<string, unknown>, visibility = "local") =>
  ({
    visibility,
    item: { id: "i", status: "completed", updatedAt: utc("2026-12-17T10:00:00Z"), ...item },
  }) as unknown as TimelineRow;

const rows = [
  row({ id: "a", type: "assistant_message" }),
  row({
    id: "b",
    type: "command_execution",
    input: "vp test",
    startedAt: utc("2026-12-17T10:00:00Z"),
    completedAt: utc("2026-12-17T10:00:03Z"),
  }),
  row({ id: "c", type: "file_change", fileName: "a.ts", additions: 4, deletions: 1 }),
  row({ id: "d", type: "dynamic_tool", toolName: "Read", input: { file_path: "b.ts" } }),
  row({ id: "e", type: "command_execution", input: "rm x", exitCode: 1, output: "x\nnegado\n" }),
  row({ id: "f", type: "command_execution", input: "inherited" }, "inherited"),
];

describe("extractActivity", () => {
  const entries = extractActivity(thread, rows);

  it("keeps local commands, edits and tool calls only", () => {
    expect(entries.map((e) => [e.kind, e.verb, e.arg])).toEqual([
      ["comandos", "Rodou", "vp test"],
      ["edicoes", "Editou", "a.ts"],
      ["ferramentas", "Leu", "b.ts"],
      ["comandos", "Rodou", "rm x"],
    ]);
  });

  it("reads time, line counts and failure from the item", () => {
    expect(entries[0]?.durationMs).toBe(3000);
    expect(entries[1]?.delta).toEqual({ additions: 4, deletions: 1 });
    expect(entries[3]).toMatchObject({ failed: true, failure: "negado" });
  });
});

describe("filters", () => {
  const other = { ...thread, id: ThreadId.make("t2") };
  const all = sortActivity([...extractActivity(thread, rows), ...extractActivity(other, rows)]);

  it("filters by kind and by thread, and counts by kind", () => {
    expect(filterActivity(all, { kind: "edicoes", thread: null })).toHaveLength(2);
    expect(filterActivity(all, { kind: null, thread: threadValue(other) })).toHaveLength(4);
    expect(filterActivity(all, { kind: "comandos", thread: threadValue(thread) })).toHaveLength(2);
    expect(countByKind(all)).toEqual({ comandos: 4, edicoes: 2, ferramentas: 2 });
  });
});

describe("groupByDay", () => {
  it("labels today and yesterday and keeps the order", () => {
    const now = new Date(2026, 11, 17, 15).getTime();
    const groups = groupByDay(
      [
        { at: new Date(2026, 11, 17, 9).getTime() },
        { at: new Date(2026, 11, 16, 23).getTime() },
        { at: new Date(2026, 11, 10, 9).getTime() },
      ] as never,
      now,
    );
    expect(groups.map((g) => g.label)).toEqual(["Hoje", "Ontem", "10 de dezembro"]);
  });
});
