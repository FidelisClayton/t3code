import type { EnvironmentId, MessageId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { choiceRows } from "./markdownChoiceDraft.ts";

export type MarkdownAnswer = { picked: ReadonlySet<string> };

/** Assistant messages followed by a user message, with the actions the replies before the next assistant message picked. */
export function deriveMarkdownAnswers(
  messages: ReadonlyArray<{ role: string; id: MessageId; text: string }>,
  thread: { environmentId: EnvironmentId; threadId: ThreadId },
) {
  const answers = new Map<MessageId, { picked: Set<string> }>();
  // Assistant messages after the last user message are unanswered.
  let pending: MessageId[] = [];
  for (const message of messages) {
    if (message.role === "assistant") {
      pending.push(message.id);
      answers.set(message.id, { picked: new Set() });
    } else if (message.role === "user") {
      pending = [];
      if (message.text.includes("Selected "))
        // A reply may answer any earlier assistant message it cites, not only the latest.
        for (const [id, answer] of answers)
          for (const row of choiceRows(message.text, { ...thread, messageId: id }))
            if (row.selected) answer.picked.add(row.key);
    }
  }
  for (const id of pending) answers.delete(id);
  return answers as ReadonlyMap<MessageId, MarkdownAnswer>;
}
