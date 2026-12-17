import * as DateTime from "effect/DateTime";

import type {
  PendingThreadRequests,
  ThreadPendingApproval,
  ThreadPendingUserInput,
} from "~/state/thread";
import type { TimelineRow } from "~/state/thread";

export type DockRequest =
  | { readonly kind: "approval"; readonly approval: ThreadPendingApproval }
  | { readonly kind: "input"; readonly input: ThreadPendingUserInput };

export const dockRequestId = (request: DockRequest) =>
  request.kind === "approval" ? request.approval.requestId : request.input.requestId;

/** Approvals and questions in one list, oldest first. */
export function dockRequests(pending: PendingThreadRequests): ReadonlyArray<DockRequest> {
  return [
    ...pending.approvals.map((approval) => ({ kind: "approval", approval }) as const),
    ...pending.userInputs.map((input) => ({ kind: "input", input }) as const),
  ].toSorted((a, b) =>
    (a.kind === "approval" ? a.approval : a.input).createdAt.localeCompare(
      (b.kind === "approval" ? b.approval : b.input).createdAt,
    ),
  );
}

const answerText = (value: unknown): string[] =>
  typeof value === "string"
    ? [value]
    : Array.isArray(value)
      ? value.filter((entry): entry is string => typeof entry === "string")
      : [];

const clock = (row: TimelineRow) =>
  DateTime.formatLocal(row.item.completedAt ?? row.item.updatedAt, {
    locale: "pt-BR",
    hour: "2-digit",
    minute: "2-digit",
  });

/**
 * Answered questions and approvals carry no row of their own in the message list, so each becomes a
 * one-line notice in its place. An approval row does not record which option was picked.
 */
export function withReceipts(rows: ReadonlyArray<TimelineRow>): ReadonlyArray<TimelineRow> {
  return rows.map((row) => {
    const { item } = row;
    if (item.type === "user_input_request" && item.questionAnswer) {
      const picked = Object.values(item.questionAnswer.answers).flatMap(answerText).join(", ");
      const message = `${picked ? `Você escolheu ${picked}` : "Você respondeu"} · ${clock(row)}`;
      return { ...row, item: { ...item, type: "system_notice" as const, message } };
    }
    if (item.type === "approval_request" && item.status === "completed") {
      const message = `Aprovação respondida · ${clock(row)}`;
      return { ...row, item: { ...item, type: "system_notice" as const, message } };
    }
    return row;
  });
}
