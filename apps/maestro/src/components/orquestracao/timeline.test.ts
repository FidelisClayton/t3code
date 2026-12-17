import { describe, expect, it } from "vite-plus/test";

import type { OrchNode } from "~/state/orchestration";
import { layoutTimeline, parallelCount } from "./timeline";

const node = (id: string, patch: Partial<OrchNode> = {}): OrchNode => ({
  id,
  threadId: id,
  parentId: "orq",
  depth: 1,
  column: 0,
  kind: "delegated",
  title: id,
  state: "done",
  line: "",
  model: null,
  startedAt: null,
  durationMs: null,
  opens: "conversa",
  ...patch,
});
const orq = node("orq", {
  parentId: null,
  kind: "orchestrator",
  startedAt: 0,
  durationMs: 1000,
  state: "working",
});

describe("layoutTimeline", () => {
  it("places bars on one axis and links each child to its parent", () => {
    const { rows, links, spanMs } = layoutTimeline(
      [
        orq,
        node("a", { startedAt: 250, durationMs: 250 }),
        node("b", { startedAt: 500, durationMs: 500 }),
      ],
      2000,
    );
    expect(spanMs).toBe(1000);
    expect(rows.map((r) => r.bar)).toEqual([
      { from: 0, to: 1 },
      { from: 0.25, to: 0.5 },
      { from: 0.5, to: 1 },
    ]);
    expect(links).toEqual([
      { parent: 0, child: 1, at: 0.25 },
      { parent: 0, child: 2, at: 0.5 },
    ]);
  });

  it("leaves a node that has not started without a bar or a link", () => {
    const { rows, links } = layoutTimeline([orq, node("q", { state: "queued" })], 2000);
    expect(rows[1]?.bar).toBeNull();
    expect(links).toEqual([]);
  });

  it("has an empty axis when nothing started", () => {
    expect(layoutTimeline([node("q")], 0).spanMs).toBe(0);
  });
});

describe("parallelCount", () => {
  it("counts working sub-agents only", () => {
    expect(
      parallelCount([
        orq,
        node("a", { state: "working" }),
        node("b", { state: "waiting" }),
        node("g", { state: "working", kind: "native-group" }),
        node("c", { state: "working", kind: "archived" }),
      ]),
    ).toBe(2);
  });
});
