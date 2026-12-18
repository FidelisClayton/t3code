import { describe, expect, it } from "vite-plus/test";

import {
  toBlocks,
  withoutActivity,
  withoutEmptyTurns,
  withoutSubagentChatter,
} from "../MessageList";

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

  it("drops tool groups and reasoning rows for the clean chat", () => {
    const blocks = withoutActivity(
      toBlocks([
        row("a", "assistant_message"),
        row("b", "reasoning"),
        row("c", "command_execution"),
        row("d", "assistant_message"),
      ]),
    );
    expect(blocks.map((block) => block.kind)).toEqual(["header", "row", "row", "actions"]);
    expect(blocks.flatMap((block) => (block.kind === "row" ? [block.row.item.type] : []))).toEqual([
      "assistant_message",
      "assistant_message",
    ]);
  });

  describe("orchestrator chatter", () => {
    const msg = (id: string, type: string, extra: object) =>
      ({ sourceItemId: id, item: { ...(row(id, type) as any).item, ...extra } }) as never;
    const chatter = [
      msg("wake", "user_message", { createdBy: "agent", text: "Delegated task t1 (x)" }),
      msg("note", "notification", { source: { kind: "delegated_task" } }),
      msg("sdk", "user_message", { createdBy: "user", text: "<task-notification>x" }),
      msg("quiet", "assistant_message", { text: " [sem novidade]\n" }),
    ];
    const human = msg("human", "user_message", { createdBy: "user", text: "oi" });
    const answer = msg("answer", "assistant_message", { text: "feito" });

    it("removes sub-agent chatter and keeps human messages and real replies", () => {
      const ids = withoutSubagentChatter([human, ...chatter, answer]).map((r) => r.sourceItemId);
      expect(ids).toEqual(["human", "answer"]);
    });

    it("drops a turn left with only its header", () => {
      const tools = withoutActivity(toBlocks([human, row("t", "command_execution")]));
      expect(withoutEmptyTurns(tools).map((b) => b.kind)).toEqual(["row"]);
      const quiet = withoutActivity(toBlocks([row("r", "reasoning"), human]));
      expect(quiet.map((b) => b.kind)).toEqual(["header", "row"]);
      expect(withoutEmptyTurns(quiet).map((b) => b.kind)).toEqual(["row"]);
    });
  });
});
