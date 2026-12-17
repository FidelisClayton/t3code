import { describe, expect, it } from "vite-plus/test";

import type { Transition } from "../../../supervisor/contract.ts";
import { axisFor, deriveSegments, percentOf } from "./timeline";

let id = 0;
const t = (
  threadId: string,
  at: number,
  kind: Transition["kind"],
  requestId: string | null = null,
): Transition => ({ id: ++id, threadId, tarefaId: "p", at, kind, requestId });

describe("deriveSegments", () => {
  it("pairs runs with their end and requests with their resolution", () => {
    const [a] = deriveSegments([
      t("a", 100, "run-started"),
      t("a", 200, "request-opened", "r1"),
      t("a", 300, "request-resolved", "r1"),
      t("a", 400, "run-completed"),
      t("a", 500, "run-started"),
      t("a", 600, "run-failed"),
      t("a", 700, "run-started"),
      t("a", 800, "request-opened", "r2"),
    ]);
    expect(a!.segments).toEqual([
      { kind: "wait", outcome: "done", start: 200, end: 300 },
      { kind: "work", outcome: "done", start: 100, end: 400 },
      { kind: "work", outcome: "failed", start: 500, end: 600 },
      { kind: "work", outcome: "open", start: 700, end: null },
      { kind: "wait", outcome: "open", start: 800, end: null },
    ]);
  });

  it("closes a run whose end was never recorded when the next one starts", () => {
    const [a] = deriveSegments([t("a", 100, "run-started"), t("a", 300, "run-started")]);
    expect(a!.segments[0]).toEqual({ kind: "work", outcome: "stopped", start: 100, end: 300 });
  });

  it("ignores a resolution with no opening and orders threads by latest activity", () => {
    const rows = deriveSegments([
      t("old", 100, "request-resolved", "x"),
      t("new", 900, "run-started"),
    ]);
    expect(rows.map((row) => row.threadId)).toEqual(["new", "old"]);
    expect(rows[1]!.segments).toEqual([]);
  });
});

describe("axisFor", () => {
  it("spans at least ten minutes and puts now just inside the end", () => {
    const now = 100 * 60_000;
    const axis = axisFor([t("a", now - 60_000, "run-started")], now);
    expect(axis.end - axis.start).toBeGreaterThan(10 * 60_000);
    expect(percentOf(axis, now)).toBeLessThan(100);
    expect(percentOf(axis, now)).toBeGreaterThan(90);
    expect(axis.ticks.every((tick) => tick % (5 * 60_000) === 0)).toBe(true);
  });
});
