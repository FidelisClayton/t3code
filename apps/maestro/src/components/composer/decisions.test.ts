import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";

import { dockRequestId, dockRequests, withReceipts } from "./decisions";

const approval = (requestId: string, createdAt: string) => ({ requestId, createdAt }) as never;
const input = (requestId: string, createdAt: string) => ({ requestId, createdAt }) as never;
const row = (item: object) => ({ sourceItemId: "r", item }) as never;
const itemOf = (rows: ReadonlyArray<unknown>) =>
  (rows[0] as { item: { type: string; message?: string } }).item;
const messageOf = (rows: ReadonlyArray<unknown>) => itemOf(rows).message;

describe("dockRequests", () => {
  it("merges approvals and questions, oldest first", () => {
    const list = dockRequests({
      approvals: [approval("a1", "2026-12-09T10:02:00Z")],
      userInputs: [input("q1", "2026-12-09T10:01:00Z"), input("q2", "2026-12-09T10:03:00Z")],
    });
    expect(list.map(dockRequestId)).toEqual(["q1", "a1", "q2"]);
    expect(list.map((request) => request.kind)).toEqual(["input", "approval", "input"]);
  });
});

describe("withReceipts", () => {
  const at = DateTime.makeUnsafe("2026-12-09T14:01:00Z");
  const times = { startedAt: null, completedAt: at, updatedAt: at };

  it("turns an answered question into a notice with the picked option", () => {
    const rows = withReceipts([
      row({
        ...times,
        type: "user_input_request",
        questionAnswer: { answers: { cache: "Invalidar por chave", tags: ["a", "b"] } },
      }),
    ]);
    expect(messageOf(rows)).toMatch(/^Você escolheu Invalidar por chave, a, b · \d{2}:\d{2}$/);
    expect(itemOf(rows).type).toBe("system_notice");
  });

  it("notes a completed approval and leaves pending requests alone", () => {
    expect(
      messageOf(withReceipts([row({ ...times, type: "approval_request", status: "completed" })])),
    ).toMatch(/^Aprovação respondida · \d{2}:\d{2}$/);
    const waiting = row({ ...times, type: "approval_request", status: "waiting" });
    const unanswered = row({ ...times, type: "user_input_request" });
    expect(withReceipts([waiting, unanswered])).toEqual([waiting, unanswered]);
  });
});
