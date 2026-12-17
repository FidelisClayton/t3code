import { describe, expect, it } from "vite-plus/test";

import { toBlocks } from "../MessageList";

const row = (id: string, type: string, runId: string | null = "r1") =>
  ({
    sourceItemId: id,
    item: { type, runId, startedAt: "2026-01-01T10:00:00Z", updatedAt: "2026-01-01T10:00:00Z" },
  }) as never;

describe("toBlocks", () => {
  it("gives the run total only to the last tool group of a run", () => {
    const blocks = toBlocks([
      row("a", "assistant_message"),
      row("b", "command_execution"),
      row("c", "assistant_message"),
      row("d", "command_execution"),
      row("e", "assistant_message"),
    ]);
    const tools = blocks.filter((block) => block.kind === "tools");
    expect(tools.map((block) => block.endsRun)).toEqual([false, true]);
  });
});
