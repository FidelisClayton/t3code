import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";

import { elapsedMs, stepNumber, toolCount } from "./runHeader";

const at = (iso: string) => DateTime.makeUnsafe(iso);
const run = (status: string, start: string | null, end: string | null = null) => ({
  status,
  startedAt: start === null ? null : at(start),
  requestedAt: at("2026-12-09T09:59:00Z"),
  completedAt: end === null ? null : at(end),
});
const T0 = Date.parse("2026-12-09T10:00:00Z");

describe("elapsedMs", () => {
  it("runs to now while a run is active", () => {
    const runs = [
      run("completed", "2026-12-09T10:00:00Z", "2026-12-09T10:01:00Z"),
      run("running", "2026-12-09T10:02:00Z"),
    ];
    expect(elapsedMs(runs, T0 + 134_000)).toBe(134_000);
  });
  it("stops at the last end once no run is active", () => {
    const runs = [run("completed", "2026-12-09T10:00:00Z", "2026-12-09T10:04:52Z")];
    expect(elapsedMs(runs, T0 + 999_000)).toBe(292_000);
  });
  it("ignores rolled back runs and is null before any start", () => {
    expect(
      elapsedMs([run("rolled_back", "2026-12-09T10:00:00Z", "2026-12-09T10:01:00Z")], T0),
    ).toBeNull();
    expect(elapsedMs([run("queued", null)], T0)).toBeNull();
  });
});

describe("stepNumber", () => {
  it("is the running step, else the steps done, else null", () => {
    expect(
      stepNumber([{ status: "completed" }, { status: "running" }, { status: "pending" }]),
    ).toEqual({ n: 2, of: 3 });
    expect(stepNumber([{ status: "completed" }, { status: "completed" }])).toEqual({ n: 2, of: 2 });
    expect(stepNumber([])).toBeNull();
  });
});

it("counts only tool calls", () => {
  expect(
    toolCount([
      { item: { type: "command_execution" } },
      { item: { type: "assistant_message" } },
      { item: { type: "file_change" } },
    ]),
  ).toBe(2);
});
