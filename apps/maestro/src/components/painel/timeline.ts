import type { Transition } from "../../../supervisor/contract.ts";

/** The supervisor's snapshot holds this many transitions; a full list means older ones were cut. */
export const TRANSITION_LIMIT = 500;
const MIN_SPAN_MS = 10 * 60_000;
const TICK_STEPS_MIN = [5, 10, 15, 30, 60, 120, 360, 720, 1440];

export interface Segment {
  /** Work is a run; wait is a request open on the user. */
  readonly kind: "work" | "wait";
  /** `open` has no end yet; the rest say how the run or request ended. */
  readonly outcome: "open" | "done" | "failed" | "stopped";
  readonly start: number;
  readonly end: number | null;
}

export interface ThreadSegments {
  readonly threadId: string;
  readonly segments: ReadonlyArray<Segment>;
  readonly lastAt: number;
}

/** One entry per thread, most recent activity first. Pairs run-started and request-opened with their end. */
export function deriveSegments(
  transitions: ReadonlyArray<Transition>,
): ReadonlyArray<ThreadSegments> {
  const byThread = new Map<string, Transition[]>();
  for (const row of transitions) {
    const list = byThread.get(row.threadId);
    if (list === undefined) byThread.set(row.threadId, [row]);
    else list.push(row);
  }
  const threads = [...byThread].map(([threadId, rows]): ThreadSegments => {
    const segments: Segment[] = [];
    let run: number | null = null;
    const waits = new Map<string, number>();
    const endRun = (end: number, outcome: Segment["outcome"]) => {
      if (run !== null) segments.push({ kind: "work", outcome, start: run, end });
      run = null;
    };
    for (const row of rows.toSorted((a, b) => a.at - b.at || a.id - b.id)) {
      switch (row.kind) {
        case "run-started":
          // A start while one is open means the end was never recorded.
          endRun(row.at, "stopped");
          run = row.at;
          break;
        case "run-completed":
          endRun(row.at, "done");
          break;
        case "run-failed":
          endRun(row.at, "failed");
          break;
        case "run-interrupted":
          endRun(row.at, "stopped");
          break;
        case "request-opened":
          waits.set(row.requestId ?? "", row.at);
          break;
        case "request-resolved": {
          const start = waits.get(row.requestId ?? "");
          if (start !== undefined) {
            segments.push({ kind: "wait", outcome: "done", start, end: row.at });
            waits.delete(row.requestId ?? "");
          }
          break;
        }
        case "subagent-created":
          break;
      }
    }
    if (run !== null) segments.push({ kind: "work", outcome: "open", start: run, end: null });
    for (const start of waits.values()) {
      segments.push({ kind: "wait", outcome: "open", start, end: null });
    }
    return { threadId, segments, lastAt: Math.max(...rows.map((row) => row.at)) };
  });
  return threads.toSorted((a, b) => b.lastAt - a.lastAt);
}

export interface Axis {
  readonly start: number;
  readonly end: number;
  readonly ticks: ReadonlyArray<number>;
}

/** From the first transition to a little past `now`, with round-minute ticks (at most about six). */
export function axisFor(transitions: ReadonlyArray<Transition>, now: number): Axis {
  const first = transitions.reduce((min, row) => Math.min(min, row.at), now);
  const span = Math.max(now - first, MIN_SPAN_MS);
  const start = now - span;
  const end = now + span * 0.04;
  const stepMin = TICK_STEPS_MIN.find((step) => span / (step * 60_000) <= 6) ?? 1440;
  const step = stepMin * 60_000;
  const ticks: number[] = [];
  for (let t = Math.ceil(start / step) * step; t <= end; t += step) ticks.push(t);
  return { start, end, ticks };
}

/** Position on the axis as a percentage, clamped to it. */
export const percentOf = (axis: Axis, time: number) =>
  Math.min(100, Math.max(0, ((time - axis.start) / (axis.end - axis.start)) * 100));
