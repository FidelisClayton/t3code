import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";

import {
  effectiveAnchor,
  FIRST_USE,
  minutesAway,
  readAnchor,
  resumeTarget,
  sinceYouLeft,
  type ResumeAnchor,
  type ResumeShell,
} from "./resume";

const LEFT = "2026-12-09T10:00:00.000Z";
const RETURNED = "2026-12-09T10:30:00.000Z";
const anchor: ResumeAnchor = {
  leftAt: LEFT,
  returnedAt: RETURNED,
  lastRoute: "#/p/env/proj/conversa",
};
const at = (minutes: number) =>
  DateTime.formatIso(DateTime.makeUnsafe(Date.parse(LEFT) + minutes * 60_000));

const shell = (id: string, patch: Partial<ResumeShell> = {}): ResumeShell =>
  ({
    environmentId: "env-1",
    id,
    projectId: "project-1",
    title: `Agente ${id}`,
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    latestRun: null,
    source: { pendingRuntimeRequest: null },
    ...patch,
  }) as unknown as ResumeShell;

const finishedAt = (id: string, minutes: number, status = "completed") =>
  shell(id, { latestRun: { status, completedAt: at(minutes) } as ResumeShell["latestRun"] });

describe("sinceYouLeft", () => {
  it("is empty on first use, with no resume target", () => {
    const shells = [finishedAt("a", 5)];
    expect(sinceYouLeft(shells, FIRST_USE)).toEqual([]);
    expect(resumeTarget(FIRST_USE)).toBeNull();
  });

  it("lists an agent that finished after leftAt once", () => {
    const entries = sinceYouLeft([finishedAt("a", 5)], anchor);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ threadId: "a", change: "finished", at: at(5) });
  });

  it("does not list an agent that finished after returnedAt", () => {
    expect(sinceYouLeft([finishedAt("a", 45)], anchor)).toEqual([]);
  });

  it("does not list an agent that finished before leftAt", () => {
    expect(sinceYouLeft([finishedAt("a", -5)], anchor)).toEqual([]);
  });

  it("lists failed and started-waiting agents with their change", () => {
    const waiting = shell("w", {
      hasPendingApprovals: true,
      source: {
        pendingRuntimeRequest: { kind: "approval", createdAt: DateTime.makeUnsafe(at(10)) },
      },
    } as unknown as Partial<ResumeShell>);
    const entries = sinceYouLeft([finishedAt("f", 7, "failed"), waiting], anchor);
    expect(entries.map((entry) => [entry.threadId, entry.change])).toEqual([
      ["f", "failed"],
      ["w", "waiting"],
    ]);
  });

  it("ignores a request that no longer waits", () => {
    const answered = shell("w", {
      source: {
        pendingRuntimeRequest: { kind: "approval", createdAt: DateTime.makeUnsafe(at(10)) },
      },
    } as unknown as Partial<ResumeShell>);
    expect(sinceYouLeft([answered], anchor)).toEqual([]);
  });
});

describe("resumeTarget and minutesAway", () => {
  it("targets the last route and measures returnedAt minus leftAt", () => {
    expect(resumeTarget(anchor)).toEqual({ route: "#/p/env/proj/conversa" });
    expect(minutesAway(anchor)).toBe(30);
  });
});

describe("readAnchor", () => {
  it("reads the stored anchor", () => {
    const store = new Map([
      ["maestro.leftAt", LEFT],
      ["maestro.returnedAt", RETURNED],
      ["maestro.lastRoute", "#/caixa"],
    ]);
    expect(readAnchor({ getItem: (key) => store.get(key) ?? null })).toEqual({
      leftAt: LEFT,
      returnedAt: RETURNED,
      lastRoute: "#/caixa",
    });
  });

  it("returns the first-use state when localStorage throws", () => {
    const throwing = {
      getItem: () => {
        throw new DOMException("denied", "SecurityError");
      },
    };
    expect(readAnchor(throwing)).toEqual(FIRST_USE);
  });
});

describe("effectiveAnchor", () => {
  const recap = {
    id: 1,
    leftAt: Date.parse(LEFT) + 60_000,
    returnedAt: Date.parse(RETURNED) + 60_000,
    text: "Dois agentes terminaram.",
    hole: false,
  };
  it("takes the window of the recap row and keeps the browser's route", () => {
    expect(effectiveAnchor(anchor, recap)).toEqual({
      leftAt: at(1),
      returnedAt: at(31),
      lastRoute: anchor.lastRoute,
    });
  });
  it("uses the localStorage window without a recap row", () => {
    expect(effectiveAnchor(anchor, null)).toBe(anchor);
  });
});
